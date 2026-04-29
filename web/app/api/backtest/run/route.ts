/**
 * POST /api/backtest/run — `/backtesting` 라이브 백테스트 프록시.
 *
 * 흐름:
 *   1. body 검증 (universe / 날짜 / 자본 / spec)
 *   2. OHLCV 1D를 DB에서 fetch (lib/data/db)
 *   3. 시작/종료 날짜 윈도우로 잘라 < 30 bars면 거부
 *   4. spec → engine StrategyDefinition 변환 (live-adapter)
 *   5. POST http://127.0.0.1:8000/backtest/run (in-memory price_data 동봉)
 *   6. baseline = 시작 close 매수 → 종료 close 매도 (web 측 직접 계산)
 *   7. 응답 변환
 *
 * Phase 1: combo (kind=combo) 미지원 — 400 거부.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  specToEnginePayload,
  ENGINE_BASE_URL,
  describeSpec,
  getStrategyLookback,
} from "@/lib/backtest/live-adapter";
import { computeBaseline } from "@/lib/backtest/baseline";
import { computeRiskMetrics } from "@/lib/backtest/risk-metrics";
import { getAdapter, DEFAULT_ADAPTER_ID } from "@/lib/data/adapters/registry";
import type { AdapterId } from "@/lib/data/adapters/types";
import type { BacktestResponse } from "@/lib/backtest/live-types";
import type { Trade, EquityPoint } from "@/lib/backtest/types";
import type { CustomStrategyDef } from "@/lib/strategy-tuning/spec";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIN_BARS = 30;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type Body = {
  /** 자산군 — 미지정 시 한국 주식. */
  assetClass?: AdapterId;
  code?: string;
  def?: CustomStrategyDef;
  startDate?: string;
  endDate?: string;
  initialCapital?: number;
};

const VALID_ADAPTERS: ReadonlySet<AdapterId> = new Set(["korea-equity", "us-equity"]);

function bad(userMessage: string, error = "bad_request", status = 400) {
  return NextResponse.json<BacktestResponse>(
    { ok: false, error, userMessage },
    { status },
  );
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return bad("요청 본문이 올바른 JSON이 아닙니다.");
  }

  // 1. 입력 검증 — 자산군 선택 → 어댑터로 universe 검증.
  const assetClass: AdapterId =
    typeof body.assetClass === "string" && VALID_ADAPTERS.has(body.assetClass as AdapterId)
      ? (body.assetClass as AdapterId)
      : DEFAULT_ADAPTER_ID;
  const adapter = getAdapter(assetClass);
  const code = typeof body.code === "string" ? body.code : "";
  const universe = await adapter.listUniverse();
  const meta = universe.find((u) => u.code === code);
  if (!meta) {
    return bad(`해당 자산군(${adapter.displayName}) universe에 없는 종목입니다.`);
  }

  if (!body.def || typeof body.def !== "object") {
    return bad("전략 정의가 없습니다.");
  }
  if (body.def.kind === "combo") {
    return bad(
      "조합 전략(AND/OR)은 곧 지원 예정입니다. 단일 전략을 선택해주세요.",
      "combo_unsupported",
    );
  }
  if (body.def.kind !== "single") {
    return bad("알 수 없는 전략 형식입니다.");
  }

  const startDate = typeof body.startDate === "string" ? body.startDate : "";
  const endDate = typeof body.endDate === "string" ? body.endDate : "";
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) {
    return bad("날짜 형식은 YYYY-MM-DD 이어야 합니다.");
  }
  if (startDate >= endDate) {
    return bad("시작일은 종료일보다 이전이어야 합니다.");
  }

  const initialCapital =
    typeof body.initialCapital === "number" && Number.isFinite(body.initialCapital)
      ? body.initialCapital
      : 0;
  if (initialCapital < 100_000) {
    return bad("초기 자본은 100,000원 이상이어야 합니다.");
  }
  // 상한 1조 KRW — JSON 직렬화 / 차트 priceFormat 안정성.
  if (initialCapital > 1_000_000_000_000) {
    return bad("초기 자본은 1조원 이하로 입력해주세요.");
  }

  // 2. OHLCV fetch — 어댑터 사용 (한국=DB, 미국=정적 CSV).
  // 어댑터에 충분히 넓은 fromDate를 주어 indicator warmup 봉도 받는다.
  const earlyFromDate = (() => {
    const d = new Date(`${startDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 365);
    return d.toISOString().slice(0, 10);
  })();
  let allBars: Awaited<ReturnType<typeof adapter.getDailyOhlcv>>;
  try {
    allBars = await adapter.getDailyOhlcv(code, earlyFromDate, endDate);
  } catch (e) {
    return bad(
      "가격 데이터 로드에 실패했습니다. 잠시 후 다시 시도해주세요.",
      e instanceof Error ? e.message : "ohlcv_fetch_failed",
      502,
    );
  }
  if (!allBars || allBars.length === 0) {
    return bad("해당 종목의 가격 데이터가 없습니다.");
  }

  // OHLCV 숫자 검증: NaN/Infinity/음수 발견 시 즉시 거부 (engine payload 깨짐 방지).
  const dated: { date: string; open: number; high: number; low: number; close: number; volume: number }[] = [];
  for (const b of allBars) {
    if (
      !Number.isFinite(b.open) ||
      !Number.isFinite(b.high) ||
      !Number.isFinite(b.low) ||
      !Number.isFinite(b.close) ||
      !Number.isFinite(b.volume) ||
      b.open <= 0 ||
      b.high <= 0 ||
      b.low <= 0 ||
      b.close <= 0
    ) {
      return bad("가격 데이터에 비정상 값이 포함되어 있습니다. 다른 종목/기간을 선택해주세요.");
    }
    dated.push(b);
  }
  const inWindow = dated.filter((b) => b.date >= startDate && b.date <= endDate);
  if (inWindow.length < MIN_BARS) {
    return bad(
      `백테스트 윈도우 안의 거래일이 ${inWindow.length}일로 너무 짧습니다 (최소 ${MIN_BARS}일).`,
    );
  }

  const buyBar = inWindow[0];
  const sellBar = inWindow[inWindow.length - 1];

  // 3. baseline 계산 — 어댑터 fee profile 사용.
  const fees = adapter.feeProfile;
  const baseline = computeBaseline({
    initialCapital,
    buyPrice: buyBar.close,
    sellPrice: sellBar.close,
    commissionRate: fees.commissionRate,
    taxRate: fees.taxRate,
  });
  // baseline 일별 곡선 — 시각 비교용. 매일 평가 = shares × close + 잔여현금.
  // 마지막 봉만 매도 net 반영 → finalCapital과 정확히 일치.
  const lastIdx = inWindow.length - 1;
  baseline.curve = inWindow.map((b, i) => {
    const value =
      i === lastIdx
        ? baseline.finalCapital
        : baseline.shares * b.close + baseline.residualCash;
    return [b.date, value] as EquityPoint;
  });

  // 4. spec → engine payload
  const single = body.def.spec;
  let payload: Awaited<ReturnType<typeof specToEnginePayload>>;
  try {
    payload = await specToEnginePayload(single);
  } catch (e) {
    return bad(
      "백테스팅 엔진 일시 점검 중입니다. [전략 비교]에서 캐시 결과를 확인하실 수 있습니다.",
      e instanceof Error ? e.message : "preset_fetch_failed",
      502,
    );
  }

  // 5. engine 호출 — price_data를 정확히 자른다.
  //
  // engine은 BacktestConfig.start_date를 cutoff에 안 쓰고 price_data 전체로 시뮬한다.
  // 따라서 startDate 이전 trade가 발생하지 않게 warmup을 정확히 lookback - 1만 보낸다.
  // 이러면 indicator 첫 값이 startDate 첫 봉에서 나와 시그널 평가가 startDate부터 시작.
  const lookback = getStrategyLookback(single);
  const warmup = Math.max(0, lookback - 1);
  const startIdx = dated.findIndex((b) => b.date >= startDate);
  const fromIdx = Math.max(0, startIdx - warmup);
  const enginePriceData = dated
    .slice(fromIdx)
    .filter((b) => b.date <= endDate);

  const enginePayload = {
    definition: { ...payload.definition, initial_capital: initialCapital },
    stock_codes: [code],
    start_date: startDate,
    end_date: endDate,
    price_data: { [code]: enginePriceData },
    user_overrides: payload.user_overrides,
    // 자산군별 수수료/세금/슬리피지 (engine BacktestConfig). 한국 외 자산군 정확도 ↑.
    commission_rate: fees.commissionRate,
    tax_rate: fees.taxRate,
    slippage_ticks: fees.slippageTicks,
  };

  let engineRes: Response;
  try {
    engineRes = await fetch(`${ENGINE_BASE_URL}/backtest/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(enginePayload),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    return bad(
      "백테스팅 엔진에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.",
      e instanceof Error ? e.message : "engine_unreachable",
      502,
    );
  }

  if (!engineRes.ok) {
    const detail = await engineRes.text().catch(() => "");
    return bad(
      `백테스트 실행 실패 (${engineRes.status}). 입력값을 확인해주세요.`,
      detail.slice(0, 200) || `engine_${engineRes.status}`,
      502,
    );
  }

  type EnginePayload = {
    initial_capital: number;
    final_capital: number;
    equity_curve: [string, number][];
    strategy_curve: [string, number][];
    baseline_curve: [string, number][];
    trades: {
      stock_code: string;
      side: "BUY" | "SELL";
      quantity: number;
      price: number;
      timestamp: string;
      commission: number;
      tax: number;
    }[];
    metrics: {
      total_return: number;
      max_drawdown: number;
      sharpe_ratio: number;
      win_rate: number;
      total_trades: number;
    };
    alpha: number;
  };

  const engine = (await engineRes.json()) as EnginePayload;

  // 6. engine 결과 후처리 — startDate 이전 데이터 cutoff + 미청산 포지션 강제 청산.
  // (a) trades cutoff: warmup 동안 발생한 trade는 사용자에게 보이지 않게 한다.
  const COMMISSION_RATE = 0.00015;
  const TAX_RATE = 0.0018;
  const sellPrice = sellBar.close;

  let trades: Trade[] = engine.trades
    .map((t) => ({
      date: t.timestamp.slice(0, 10),
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      commission: t.commission,
      tax: t.tax,
    }))
    .filter((t) => t.date >= startDate && t.date <= endDate);

  // (b) 강제 청산: cutoff 후 마지막 trade가 BUY면 endDate close에 SELL 추가.
  // engine에는 force-liquidate 로직이 없어 baseline과 fair 비교를 위해 web에서 처리.
  let forceLiquidated = false;
  let lastBuyIdx = -1;
  for (let i = trades.length - 1; i >= 0; i--) {
    if (trades[i].side === "BUY") {
      lastBuyIdx = i;
      break;
    }
    if (trades[i].side === "SELL") break;
  }
  if (lastBuyIdx !== -1) {
    const buyTrade = trades[lastBuyIdx];
    const amount = buyTrade.quantity * sellPrice;
    trades.push({
      date: sellBar.date,
      side: "SELL",
      quantity: buyTrade.quantity,
      price: sellPrice,
      commission: amount * COMMISSION_RATE,
      tax: amount * TAX_RATE,
    });
    forceLiquidated = true;
  }

  // (c) equity_curve cutoff: startDate 이전 포인트 제거.
  // 강제 청산 시 마지막 equity 값을 재계산 (engine은 매도 안 했으므로 보유 평가액으로 끝남).
  const equityCurveAll: EquityPoint[] = engine.equity_curve.map(([d, v]) => [d, v]);
  let equityCurve: EquityPoint[] = equityCurveAll.filter(
    ([d]) => d >= startDate && d <= endDate,
  );

  let finalCapital: number;
  if (forceLiquidated && trades.length > 0) {
    // 강제 청산 trade의 net 수익을 마지막 equity에 반영.
    const liq = trades[trades.length - 1];
    const sellAmount = liq.quantity * liq.price;
    const sellNet = sellAmount - liq.commission - liq.tax;
    // engine 마지막 equity는 보유 평가액 + 잔여현금. 강제매도 후 = 잔여현금 + sellNet.
    // 잔여현금 = engineLastEquity - 보유평가액(quantity * lastClose).
    const engineLastEquity = equityCurveAll.length > 0
      ? equityCurveAll[equityCurveAll.length - 1][1]
      : engine.final_capital;
    const heldValue = liq.quantity * liq.price;
    const cashAfter = engineLastEquity - heldValue + sellNet;
    finalCapital = cashAfter;
    if (equityCurve.length > 0) {
      equityCurve[equityCurve.length - 1] = [
        equityCurve[equityCurve.length - 1][0],
        finalCapital,
      ];
    }
  } else {
    finalCapital =
      equityCurve.length > 0
        ? equityCurve[equityCurve.length - 1][1]
        : engine.final_capital;
  }

  // (d) 메트릭 재계산 — totalReturn은 cutoff/강제청산 반영.
  const strategyReturn = (finalCapital - initialCapital) / initialCapital;
  const totalTrades = trades.length;
  const baselineReturn = baseline.totalReturn;
  const alphaPp = (strategyReturn - baselineReturn) * 100;

  // (e) 리스크 메트릭 — 어댑터의 default benchmark.
  // 한국주식: KOSPI (또는 KOSDAQ 종목은 KOSDAQ), 미국주식: S&P 500.
  let benchId = adapter.defaultBenchmark.id;
  let benchLabel = adapter.defaultBenchmark.displayName;
  if (assetClass === "korea-equity" && meta.market === "KOSDAQ") {
    benchId = "KOSDAQ";
    benchLabel = "KOSDAQ 종합지수";
  }
  const benchBars = await adapter.getBenchmarkBars(benchId);
  const risk = computeRiskMetrics(equityCurve, benchBars, benchLabel);

  const priceLine = inWindow.map((b) => ({
    time: b.date,
    value: b.close,
  }));

  const ok: BacktestResponse = {
    ok: true,
    assetClass,
    currency: adapter.currency,
    currencySymbol: adapter.currencySymbol,
    assetClassLabel: adapter.displayName,
    feeLabel: fees.label,
    benchmarkLabel: benchLabel,
    code,
    stockName: meta.name,
    startDate,
    endDate,
    initialCapital,
    strategyName: describeSpec(single),
    barsCount: inWindow.length,
    strategy: {
      equityCurve,
      trades,
      finalCapital,
      totalReturn: strategyReturn,
      totalTrades,
      winRate: Number.isFinite(engine.metrics.win_rate) ? engine.metrics.win_rate : null,
      maxDrawdown: Number.isFinite(engine.metrics.max_drawdown) ? engine.metrics.max_drawdown : null,
      sharpeRatio: Number.isFinite(engine.metrics.sharpe_ratio) ? engine.metrics.sharpe_ratio : null,
      risk,
    },
    baseline,
    alphaPp,
    priceLine,
    forceLiquidated,
  };
  return NextResponse.json(ok);
}
