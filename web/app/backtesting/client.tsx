"use client";

/**
 * /backtesting client — form + 라이브 결과.
 *
 * Form: 종목 select(50) + 내 전략 select(localStorage) + 시작/종료 + 초기 자본 + 실행
 * Result:
 *   - KPI 비교 박스: baseline (시작일 close 매수→종료일 close 매도) vs 전략 (engine)
 *   - 차트: pane 0 가격+B/S 마커, pane 1 자본 곡선 (전략만)
 *   - 거래표
 *
 * combo 전략은 Phase 1 미지원 — select option에서 비활성화.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useCustomStrategies } from "@/lib/strategy-tuning/store";
import { describeDef } from "@/lib/strategy-tuning/lookup";
import type { BacktestingChatCtx } from "@/lib/actions/backtestingChatPrompt";
import type { BacktestingAction } from "@/lib/actions/backtesting-schema";
import type { BacktestResponse } from "@/lib/backtest/live-types";
import { BacktestingChart } from "./chart-client";
import { BacktestingChatPanel } from "./chat-panel";

export type AssetClassOption = {
  id: "korea-equity" | "us-equity" | "fx";
  displayName: string;
  currency: "KRW" | "USD";
  currencySymbol: string;
  feeLabel: string;
  disclaimer: string;
  /** 자산군 데이터 가용 윈도우. UI form min/max에 사용. */
  availableFrom: string | null;
  availableTo: string | null;
  codes: { code: string; name: string; market: string }[];
};

type Props = {
  options: AssetClassOption[];
};

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
function shiftDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function fmtPct(n: number, frac = 2): string {
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${(Math.abs(n) * 100).toFixed(frac)}%`;
}
function fmtPp(n: number, frac = 2): string {
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(frac)}%p`;
}
function fmtMoney(n: number, symbol = "₩"): string {
  if (!Number.isFinite(n)) return "—";
  return `${symbol}${n.toLocaleString("ko-KR", { maximumFractionDigits: 0 })}`;
}

const DEFAULT_END = todayISO();
const DEFAULT_START = shiftDays(DEFAULT_END, -365);
const KRW_DEFAULT_CAPITAL = 100_000_000; // 1억
const USD_DEFAULT_CAPITAL = 100_000; // 10만 달러

export function BacktestingClient({ options }: Props) {
  const customs = useCustomStrategies();

  // 자산군 select — 한국주식 default. fx는 universe 비어있어 disable.
  const enabledOptions = useMemo(
    () => options.filter((o) => o.codes.length > 0),
    [options],
  );
  const [assetClass, setAssetClass] = useState<AssetClassOption["id"]>(
    enabledOptions[0]?.id ?? "korea-equity",
  );
  const currentOption = useMemo(
    () => options.find((o) => o.id === assetClass) ?? options[0],
    [options, assetClass],
  );
  const codes = currentOption?.codes ?? [];

  const [code, setCode] = useState<string>(codes[0]?.code ?? "");
  const [stratId, setStratId] = useState<string>("");
  const [startDate, setStartDate] = useState(DEFAULT_START);
  const [endDate, setEndDate] = useState(DEFAULT_END);
  const [capital, setCapital] = useState(KRW_DEFAULT_CAPITAL);
  const [running, setRunning] = useState(false);

  // 자산군 변경 시 종목 + capital + 날짜 윈도우 갱신.
  useEffect(() => {
    if (codes.length === 0) return;
    if (!codes.some((c) => c.code === code)) {
      setCode(codes[0].code);
    }
    setCapital(currentOption?.currency === "USD" ? USD_DEFAULT_CAPITAL : KRW_DEFAULT_CAPITAL);
    // 가용 윈도우로 날짜 clamp — US CSV는 좁은 범위 (~1Y).
    const af = currentOption?.availableFrom;
    const at = currentOption?.availableTo;
    if (at) {
      setEndDate(at);
      // 시작은 종료 1Y 전 (가능한 한)
      const fallbackStart = shiftDays(at, -365);
      const newStart = af && fallbackStart < af ? af : fallbackStart;
      setStartDate(newStart);
    }
    hasAutoRun.current = false; // 자산군 바뀌면 자동 실행 다시.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetClass]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<BacktestResponse, { ok: true }> | null>(
    null,
  );
  const abortRef = useRef<AbortController | null>(null);

  // 첫 렌더 시 single 전략 자동 선택.
  useEffect(() => {
    if (stratId) return;
    // 기본 선택 우선순위: 스토캐스틱(매매 신호 활발) → 첫 번째 single 전략.
    // RSI 14/30처럼 1Y 기간 trades=0 가능성 있는 전략을 첫 화면 결과로 보여주지 않기 위함.
    const stoch = customs.find(
      (c) => c.def.kind === "single" && c.def.spec.base === "stochastic",
    );
    const firstSingle = stoch ?? customs.find((c) => c.def.kind === "single");
    if (firstSingle) setStratId(firstSingle.id);
  }, [customs, stratId]);

  // ★ 첫 진입 시 default 값으로 1회 자동 실행 — 빈 페이지로 보이지 않게.
  const hasAutoRun = useRef(false);

  const selectedStrat = useMemo(
    () => customs.find((c) => c.id === stratId) ?? null,
    [customs, stratId],
  );
  const selectedCode = useMemo(
    () => codes.find((c) => c.code === code) ?? null,
    [codes, code],
  );

  const canRun =
    !!selectedStrat &&
    selectedStrat.def.kind === "single" &&
    !!code &&
    !!startDate &&
    !!endDate &&
    startDate < endDate &&
    capital >= 100_000 &&
    !running;

  async function run() {
    if (!selectedStrat || selectedStrat.def.kind !== "single") return;
    setRunning(true);
    setError(null);
    setResult(null);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch("/api/backtest/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetClass,
          code,
          def: selectedStrat.def,
          startDate,
          endDate,
          initialCapital: capital,
        }),
        signal: ctrl.signal,
      });
      const body = (await res.json()) as BacktestResponse;
      if (!body.ok) {
        setError(body.userMessage);
      } else {
        setResult(body);
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  // 자동 실행: stratId 셋팅 + canRun 충족 시 1회만.
  useEffect(() => {
    if (hasAutoRun.current) return;
    if (!selectedStrat || selectedStrat.def.kind !== "single") return;
    if (!canRun) return;
    hasAutoRun.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStrat, canRun]);

  const chatCtx: BacktestingChatCtx = useMemo(
    () => ({
      assetClass,
      code,
      name: selectedCode?.name,
      strategyId: selectedStrat?.id ?? stratId,
      strategyName: selectedStrat?.name,
      strategyParams: selectedStrat?.def,
      startDate,
      endDate,
      initialCapital: capital,
      currency: currentOption?.currency ?? "KRW",
      strategyIds: customs.map((c) => c.id),
      assetClassIds: options.map((o) => o.id),
      lastResult: result
        ? {
            totalReturn: result.strategy.totalReturn,
            baselineReturn: result.baseline.totalReturn,
            alphaPp: result.alphaPp,
            finalCapital: result.strategy.finalCapital,
            maxDrawdown: result.strategy.maxDrawdown,
            winRate: result.strategy.winRate,
            sharpeRatio: result.strategy.sharpeRatio,
            totalTrades: result.strategy.totalTrades,
            forceLiquidated: result.forceLiquidated,
          }
        : null,
      recentTrades: result
        ? result.strategy.trades.slice(-5).map((t) => ({
            date: t.date,
            side: t.side,
            quantity: t.quantity,
            price: t.price,
            commission: t.commission,
            tax: t.tax,
          }))
        : [],
    }),
    [
      assetClass,
      capital,
      code,
      currentOption?.currency,
      customs,
      endDate,
      options,
      result,
      selectedCode?.name,
      selectedStrat,
      startDate,
      stratId,
    ],
  );

  function handleChatAction(action: BacktestingAction) {
    switch (action.kind) {
      case "change_strategy":
        if (customs.some((c) => c.id === action.strategyId)) {
          setStratId(action.strategyId);
          hasAutoRun.current = false;
        }
        break;
      case "change_asset_class":
        if (options.some((o) => o.id === action.id && o.codes.length > 0)) {
          setAssetClass(action.id as AssetClassOption["id"]);
        }
        break;
      case "change_period":
        setStartDate(action.start);
        setEndDate(action.end);
        hasAutoRun.current = false;
        break;
      case "change_capital":
        setCapital(action.amount);
        hasAutoRun.current = false;
        break;
      case "run_backtest":
        void run();
        break;
      case "no_action":
        break;
    }
  }

  return (
    <>
      <div className="backtesting-page">
        <section className="card backtesting-form-card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">BTL</span>백테스팅 — 라이브
          </div>
          <div className="card-meta strategies-meta">
            <span className="cached-badge live-badge" title="백테스트 엔진 실시간 호출">live</span>
            <span>·</span>
            <span>{currentOption?.displayName} · 통화 {currentOption?.currency} · {currentOption?.feeLabel}</span>
          </div>
        </div>

        <div className="backtesting-form">
          <label className="bt-field">
            <span className="bt-field-label dim">자산군</span>
            <select
              className="bt-input"
              value={assetClass}
              onChange={(e) => setAssetClass(e.target.value as AssetClassOption["id"])}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id} disabled={o.codes.length === 0}>
                  {o.displayName}
                  {o.codes.length === 0 ? " (준비 중)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="bt-field">
            <span className="bt-field-label dim">종목 ({codes.length})</span>
            <select
              className="bt-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            >
              {codes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </label>

          <label className="bt-field bt-field-strat">
            <span className="bt-field-label dim">내 전략</span>
            {customs.length === 0 ? (
              <div className="bt-empty muted">
                <Link href="/strategies" className="link-underline">
                  전략 비교
                </Link>{" "}
                페이지의 빌더에서 먼저 전략을 추가하세요.
              </div>
            ) : (
              <select
                className="bt-input"
                value={stratId}
                onChange={(e) => setStratId(e.target.value)}
              >
                <option value="" disabled>
                  전략 선택…
                </option>
                {customs.map((c) => {
                  const isCombo = c.def.kind === "combo";
                  return (
                    <option key={c.id} value={c.id} disabled={isCombo}>
                      {c.name}
                      {isCombo ? " (조합 전략은 곧 지원)" : ""}
                    </option>
                  );
                })}
              </select>
            )}
            {selectedStrat && (
              <span className="bt-field-hint dim">
                {describeDef(selectedStrat.def)}
              </span>
            )}
          </label>

          <label className="bt-field">
            <span className="bt-field-label dim">시작일</span>
            <input
              type="date"
              className="bt-input"
              value={startDate}
              min={currentOption?.availableFrom ?? undefined}
              max={endDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            {currentOption?.availableFrom && (
              <span className="bt-field-hint dim">
                가용 {currentOption.availableFrom} ~ {currentOption.availableTo}
              </span>
            )}
          </label>

          <label className="bt-field">
            <span className="bt-field-label dim">종료일</span>
            <input
              type="date"
              className="bt-input"
              value={endDate}
              min={startDate}
              max={currentOption?.availableTo ?? DEFAULT_END}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>

          <label className="bt-field">
            <span className="bt-field-label dim">초기 자본 ({currentOption?.currency ?? "—"})</span>
            <input
              type="number"
              className="bt-input"
              step={currentOption?.currency === "USD" ? 1000 : 100000}
              min={currentOption?.currency === "USD" ? 1000 : 100000}
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value) || 0)}
            />
          </label>

          <button
            type="button"
            className="bt-run-btn"
            onClick={run}
            disabled={!canRun}
          >
            {running ? "실행 중…" : "백테스트 실행"}
          </button>
        </div>

        {error && (
          <div className="bt-error" role="alert">
            ⚠ {error}
          </div>
        )}
        {currentOption?.disclaimer && (
          <div className="bt-disclaimer dim">
            <strong>데이터 출처</strong> · {currentOption.disclaimer}
          </div>
        )}
        </section>

        {result && <BacktestingResult result={result} />}
      </div>

      <aside className="backtesting-chat-area">
        <BacktestingChatPanel ctx={chatCtx} onAction={handleChatAction} />
      </aside>
    </>
  );
}

function BacktestingResult({
  result,
}: {
  result: Extract<BacktestResponse, { ok: true }>;
}) {
  const {
    strategy,
    baseline,
    alphaPp,
    code,
    stockName,
    startDate,
    endDate,
    initialCapital,
    strategyName,
    barsCount,
    forceLiquidated,
    currency,
    currencySymbol,
    assetClassLabel,
    feeLabel,
    benchmarkLabel,
  } = result;
  const stratWin = alphaPp > 0;
  const $ = currencySymbol;
  const fmt = (n: number) => fmtMoney(n, $);

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">CMP</span>금액 비교 (baseline vs 내 전략)
          </div>
          <div className="card-meta">
            <span className={`bt-currency-badge bt-currency-${currency.toLowerCase()}`}>{currency}</span>
            {stockName} ({code}) · {startDate} ~ {endDate} · 초기 {fmt(initialCapital)} · {barsCount} 거래일 · {assetClassLabel}
            {forceLiquidated && (
              <>
                <span> · </span>
                <span className="bt-force-liq" title="마지막 매수가 종료일까지 미청산이라 종료일 close에 강제 매도하여 baseline과 fair 비교했습니다.">
                  종료일 강제 매도 적용
                </span>
              </>
            )}
          </div>
          <div className="bt-data-note dim" title="가격은 KIS Open API 원시 데이터(raw)로, 현금 배당 및 주식 분할이 반영되지 않은 종가입니다. 장기 1Y 백테스트의 경우 실제 수익률과 차이가 있을 수 있습니다.">
            ⚠ 가격은 배당·분할 미조정 raw 종가 기준 <sup className="num dim" style={{ fontSize: 9, marginLeft: 2 }}>?</sup>
          </div>
        </div>

        <div className="bt-cmp-grid">
          <div className="bt-cmp-col bt-cmp-baseline">
            <div className="bt-cmp-head dim">기준선 (단순 매수·보유)</div>
            <div className="bt-cmp-sub dim">
              시작일 close 매수 → 종료일 close 매도 · {feeLabel}
            </div>
            <div className="bt-cmp-rows">
              <div><span className="dim">매수가</span> <span className="num">{fmt(baseline.buyPrice)}</span></div>
              <div><span className="dim">매도가</span> <span className="num">{fmt(baseline.sellPrice)}</span></div>
              <div><span className="dim">매수 주수</span> <span className="num">{baseline.shares}주</span></div>
              <div><span className="dim">최종 자본</span> <span className="num">{fmt(baseline.finalCapital)}</span></div>
              <div className="bt-cmp-hl">
                <span className="dim">총 수익률</span>{" "}
                <span className={`num ${baseline.totalReturn >= 0 ? "pos" : "neg"}`}>
                  {fmtPct(baseline.totalReturn)}
                </span>
              </div>
            </div>
          </div>

          <div className="bt-cmp-col bt-cmp-strategy">
            <div className="bt-cmp-head">{strategyName}</div>
            <div className="bt-cmp-sub dim">전략 시그널대로 매수·매도 반복</div>
            {strategy.totalTrades === 0 && (
              <div className="bt-no-trades-warning">
                ⚠ <strong>이 전략이 {startDate} ~ {endDate} 동안 매수·매도 신호를 한 번도 발생시키지 않았어요.</strong>
                <span className="dim"> 파라미터(임계·기간 등)를 조정하거나 기간을 더 길게/다른 구간으로 바꿔서 다시 실행해보세요.</span>
              </div>
            )}
            <div className="bt-cmp-rows">
              <div><span className="dim">거래 건수</span> <span className="num">{strategy.totalTrades}건</span></div>
              <div><span className="dim">승률</span> <span className="num">{strategy.winRate != null ? fmtPct(strategy.winRate, 1) : "—"}</span></div>
              <div><span className="dim">최대 낙폭(MDD)</span> <span className="num neg">{strategy.maxDrawdown != null ? fmtPct(strategy.maxDrawdown) : "—"}</span></div>
              <div title="하위 5% 일수익률 (Historical 1-day VaR)">
                <span className="dim">VaR 95% (1일)</span>{" "}
                <span className="num neg">{strategy.risk.var95 != null ? fmtPct(strategy.risk.var95) : "—"}</span>
              </div>
              <div title={`${strategy.risk.benchmark ?? "—"} 대비 변동성 — 1보다 크면 시장보다 변동`}>
                <span className="dim">Beta (vs {strategy.risk.benchmark ?? "—"})</span>{" "}
                <span className="num">{strategy.risk.beta != null ? strategy.risk.beta.toFixed(2) : "—"}</span>
              </div>
              <div title="시장 변동(Beta × 시장수익률)을 제거한 초과 수익. Jensen's α 단순화.">
                <span className="dim">시장보정 α (vs {strategy.risk.benchmark ?? "—"})</span>{" "}
                <span className={`num ${strategy.risk.alphaJensen != null && strategy.risk.alphaJensen >= 0 ? "pos" : "neg"}`}>
                  {strategy.risk.alphaJensen != null ? fmtPct(strategy.risk.alphaJensen) : "—"}
                </span>
              </div>
              <div><span className="dim">최종 자본</span> <span className="num">{fmt(strategy.finalCapital)}</span></div>
              <div className="bt-cmp-hl">
                <span className="dim">총 수익률</span>{" "}
                <span className={`num ${strategy.totalReturn >= 0 ? "pos" : "neg"}`}>
                  {fmtPct(strategy.totalReturn)}
                </span>
              </div>
            </div>
          </div>

          <div className={`bt-cmp-alpha ${stratWin ? "pos" : "neg"}`}>
            <div className="bt-cmp-alpha-label dim">전략 − 기준선</div>
            <div className={`bt-cmp-alpha-value num ${stratWin ? "pos" : "neg"}`}>
              {fmtPp(alphaPp)}
            </div>
            <div className="bt-cmp-alpha-hint dim">
              {stratWin
                ? "전략이 단순 보유보다 우월한 결과"
                : "단순 보유가 전략보다 우월한 결과"}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">CHT</span>가격 + 매매 시점 + 자본 곡선
          </div>
          <div className="card-meta">
            가격 라인에 BUY(▲) / SELL(▼) 마커 · 보조 pane은 전략 자본 변화
          </div>
        </div>
        <BacktestingChart
          priceLine={result.priceLine}
          equityCurve={strategy.equityCurve}
          baselineCurve={baseline.curve}
          trades={strategy.trades}
          currency={currency}
        />
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">TRD</span>거래 기록
          </div>
          <div className="card-meta">
            {strategy.trades.length}건 · 시뮬레이션 BUY/SELL 시점 (수수료·세금 반영)
          </div>
        </div>
        <div className="trade-table trade-table-bt">
          <div className="trade-row head dim">
            <span>일자</span>
            <span>방향</span>
            <span style={{ textAlign: "right" }}>수량</span>
            <span style={{ textAlign: "right" }}>체결가</span>
            <span style={{ textAlign: "right" }}>손익(직전 매수 대비)</span>
            <span style={{ textAlign: "right" }}>수수료</span>
            <span style={{ textAlign: "right" }}>세금</span>
          </div>
          {strategy.trades.length === 0 ? (
            <div className="trade-empty muted">거래 발생 없음 — 전략 시그널이 윈도우 안에서 발동하지 않음</div>
          ) : (
            (() => {
              let lastBuy: number | null = null;
              return strategy.trades.map((t, i) => {
                let plPct: number | null = null;
                if (t.side === "BUY") {
                  lastBuy = t.price;
                } else if (t.side === "SELL" && lastBuy && lastBuy > 0) {
                  plPct = ((t.price - lastBuy) / lastBuy) * 100;
                  lastBuy = null;
                }
                const plCls =
                  plPct == null ? "dim" : plPct >= 0 ? "pos" : "neg";
                const plText =
                  plPct == null
                    ? "—"
                    : `${plPct >= 0 ? "+" : "−"}${Math.abs(plPct).toFixed(2)}%`;
                return (
                  <div className="trade-row" key={`${t.date}-${i}`}>
                    <span className="num">{t.date}</span>
                    <span className={`trade-side trade-${t.side.toLowerCase()}`}>
                      {t.side === "BUY" ? "매수" : "매도"}
                    </span>
                    <span className="num" style={{ textAlign: "right" }}>{t.quantity}</span>
                    <span className="num" style={{ textAlign: "right" }}>{fmt(t.price)}</span>
                    <span
                      className={`num ${plCls}`}
                      style={{ textAlign: "right", fontWeight: plPct != null ? 600 : 400 }}
                    >
                      {plText}
                    </span>
                    <span className="num dim" style={{ textAlign: "right" }}>{fmt(t.commission)}</span>
                    <span className="num dim" style={{ textAlign: "right" }}>{fmt(t.tax)}</span>
                  </div>
                );
              });
            })()
          )}
        </div>
      </section>
    </>
  );
}
