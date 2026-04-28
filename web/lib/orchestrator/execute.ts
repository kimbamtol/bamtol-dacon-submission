/**
 * Tool Executor — RoutingResult.tool_calls 를 위상 정렬 후 실행해 결과 매핑을 만든다.
 *
 * 각 도구는 lib/metrics/* (분석 함수) + lib/tools/* (universe 도구)에 이미 구현됨.
 * 본 모듈은 도구 호출 args 객체를 해당 함수 인자로 정규화하고, 결과를 call_id 키 맵에 모은다.
 *
 * 정책:
 *   - 한 도구 실패 → 해당 call_id에 `{ error }` 기록, 다른 도구 계속 (ROUTING §11 도구 호출 실패).
 *   - input_from 의존성: 이번 단계에서는 단순화 — 종속 호출도 자체 args만으로 실행 (ohlcv는
 *     snapshot에서 직접 슬라이스). 정밀 와이어링은 후속.
 *   - server-only.
 */

import { computeBbands } from "../metrics/bbands";
import { computeCagr } from "../metrics/cagr";
import { computeMa20, computeMa60 } from "../metrics/ma";
import { computeMacd } from "../metrics/macd";
import { computeMdd } from "../metrics/mdd";
import { computeMomentum } from "../metrics/momentum";
import { computeReturn, type ReturnPeriod } from "../metrics/return";
import { computeRsi } from "../metrics/rsi";
import { computeSharpe } from "../metrics/sharpe";
import { computeStoch } from "../metrics/stoch";
import { computeVol } from "../metrics/vol";
import { dailyReturns } from "../metrics/_math";
import { findByCode, UNIVERSE } from "../routing/universe";
import type {
  Metric,
  Period,
  RoutingResult,
  ToolCall,
  ToolName,
} from "../routing/types";
import { getCorrelation } from "../tools/correlation";
import { findOutliers } from "../tools/outliers";
import { getSectorAggregate } from "../tools/sectorAggregate";
import { getRankingSorted, getSummary } from "../backtest/results";
import { getSectorHeatmap } from "../tools/sectorHeatmap";
import {
  closesOf,
  getMarketIndexSlice,
  getOhlcvAll,
  getOhlcvSlice,
  getOhlcvSliceMany,
} from "../data/snapshot";

export type ToolError = { error: string };
export type ToolResult = unknown;
export type ToolResults = Record<string, ToolResult | ToolError>;

// ── 메인 진입 ─────────────────────────────────────────
export function executeTools(result: RoutingResult): ToolResults {
  const out: ToolResults = {};
  // depends_on 만족할 때만 실행 — 단순 위상 정렬 (DAG ≤ 3, 사이클 없음 보장).
  const remaining = new Set(result.tool_calls);
  let safety = 0;
  while (remaining.size > 0 && safety < 100) {
    safety++;
    let progressed = false;
    for (const call of remaining) {
      if (call.depends_on.every((d) => d in out)) {
        try {
          out[call.call_id] = runOne(call, result);
        } catch (e) {
          out[call.call_id] = {
            error: e instanceof Error ? e.message : "unknown_error",
          };
        }
        remaining.delete(call);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  // 남은 호출(사이클·미해결 의존) — 에러 기록
  for (const call of remaining) {
    out[call.call_id] = { error: "unresolved_dependency" };
  }
  return out;
}

// ── 도구별 실행 ────────────────────────────────────────
function runOne(call: ToolCall, result: RoutingResult): ToolResult {
  const name = call.name as ToolName;
  switch (name) {
    case "getTickerMetadata":
      return execGetTickerMetadata(call, result);
    case "getOhlcv":
      return execGetOhlcv(call, result);
    case "calcIndicator":
      return execCalcIndicator(call, result);
    case "getCorrelation":
      return execGetCorrelation(call, result);
    case "findOutliers":
      return execFindOutliers(call, result);
    case "getSectorHeatmap":
      return execGetSectorHeatmap(call, result);
    case "getSectorAggregate":
      return execGetSectorAggregate(call, result);
    case "getMarketIndex":
      return execGetMarketIndex(call, result);
    case "runBacktest":
      return execRunBacktest();
    case "getStrategyRanking":
      return execGetStrategyRanking(call);
  }
}

// ── helpers ────────────────────────────────────────────
function resolveTickers(call: ToolCall, result: RoutingResult): string[] {
  const args = call.args;
  const a = args.tickers;
  if (a === "*") return UNIVERSE.map((e) => e.code);
  if (Array.isArray(a)) return a.filter((x): x is string => typeof x === "string");
  if (typeof a === "string") return [a];
  // input_from으로 부모에서 받은 케이스 — 슬롯의 tickers 사용
  return result.slots.tickers;
}

function resolvePeriod(call: ToolCall, fallback: Period | null): Period {
  const p = call.args.period;
  if (typeof p === "string" && isPeriod(p)) return p;
  return fallback ?? "3M";
}

function isPeriod(p: string): p is Period {
  return ["1W", "1M", "30D", "3M", "1Y", "ALL"].includes(p);
}

// ── 1) getTickerMetadata ───────────────────────────────
function execGetTickerMetadata(call: ToolCall, result: RoutingResult) {
  const tickers = resolveTickers(call, result);
  const items = tickers.map((t) => {
    const e = findByCode(t);
    return e
      ? { ticker: e.code, name: e.name, sector: e.sector, market: e.market }
      : { ticker: t, error: "not_in_universe" };
  });
  return { items };
}

// ── 2) getOhlcv ────────────────────────────────────────
function execGetOhlcv(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const tickersArg = call.args.tickers;
  if (tickersArg === "*") {
    const map = getOhlcvAll(period);
    // 전체 50종목 OHLCV는 너무 큼 — 응답에는 close 시리즈만 + 길이.
    const items: Array<{ ticker: string; closes: number[]; n: number }> = [];
    for (const [t, bars] of map) {
      items.push({ ticker: t, closes: closesOf(bars), n: bars.length });
    }
    return { period, scope: "universe", items };
  }
  const tickers = resolveTickers(call, result);
  const map = getOhlcvSliceMany(tickers, period);
  const items = tickers.map((t) => {
    const bars = map.get(t);
    if (!bars) return { ticker: t, error: "not_in_universe" };
    return { ticker: t, bars, closes: closesOf(bars) };
  });
  return { period, tickers, items };
}

// ── 3) calcIndicator — metric 13종 분기 ───────────────
function execCalcIndicator(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const metrics = normalizeMetrics(call.args.metric);
  const tickers = resolveTickers(call, result);
  const out: Array<{
    ticker: string;
    values: Record<string, unknown>;
    error?: string;
  }> = [];
  for (const t of tickers) {
    const bars = getOhlcvSlice(t, "ALL"); // metric별 lookback 다양 — 충분한 데이터 후 슬라이스
    if (!bars) {
      out.push({ ticker: t, values: {}, error: "not_in_universe" });
      continue;
    }
    const closes = closesOf(bars);
    const values: Record<string, unknown> = {};
    for (const m of metrics) {
      try {
        values[m] = computeMetric(m, closes, bars, period);
      } catch (e) {
        values[m] = { error: e instanceof Error ? e.message : "compute_error" };
      }
    }
    out.push({ ticker: t, values });
  }
  return { period, metrics, items: out };
}

function normalizeMetrics(arg: unknown): Metric[] {
  if (Array.isArray(arg)) {
    return arg.filter((x): x is Metric => typeof x === "string");
  }
  if (typeof arg === "string") return [arg as Metric];
  return [];
}

type AnyBar = { high: number; low: number; close: number };

function computeMetric(
  m: Metric,
  closes: number[],
  bars: readonly AnyBar[],
  period: Period,
): unknown {
  switch (m) {
    case "RETURN": {
      const p = mapReturnPeriod(period);
      return { value: computeReturn(closes, p), period: p };
    }
    case "VOL": {
      const p = mapVolPeriod(period);
      return { value: computeVol(closes, p), period: p };
    }
    case "SHARPE": {
      const p = mapSharpePeriod(period);
      return { value: computeSharpe(closes, p, 0), period: p };
    }
    case "MDD": {
      const p = mapMddPeriod(period);
      return { value: computeMdd(closes, p), period: p };
    }
    case "RSI":
      return { value: computeRsi(closes), window: 14 };
    case "MACD":
      return computeMacd(closes);
    case "STOCH":
      return computeStoch(bars);
    case "MA20":
      return { value: computeMa20(closes) };
    case "MA60":
      return { value: computeMa60(closes) };
    case "BBAND":
      return computeBbands(closes);
    case "CAGR":
      return { value: computeCagr(closes) };
    case "MOMENTUM_60D":
      return { value: computeMomentum(closes) };
    case "WIN_RATE":
      // 백테스트 결과 PNL 필요 — calcIndicator로 산출 X. mock.
      return { error: "win_rate requires backtest pnl, not raw ohlcv" };
  }
}

function mapReturnPeriod(p: Period): ReturnPeriod {
  switch (p) {
    case "1W":
    case "1M":
    case "3M":
    case "1Y":
      return p;
    case "30D":
      return "1M"; // RETURN 정의는 1W/1M/3M/1Y만 — 30D는 1M로 fallback
    case "ALL":
      return "1Y";
  }
}

function mapVolPeriod(p: Period): "30D" | "3M" | "1Y" | "ALL" {
  switch (p) {
    case "30D":
    case "3M":
    case "1Y":
    case "ALL":
      return p;
    case "1W":
    case "1M":
      return "30D"; // VOL은 30D 일간 / 3M·1Y·ALL annualized
  }
}

function mapSharpePeriod(p: Period): "3M" | "1Y" | "ALL" {
  switch (p) {
    case "3M":
    case "1Y":
    case "ALL":
      return p;
    case "1W":
    case "1M":
    case "30D":
      return "3M"; // 짧은 period 요청 시 SHARPE는 3M로 fallback
  }
}

function mapMddPeriod(p: Period): "3M" | "1Y" | "ALL" {
  return mapSharpePeriod(p); // 동일
}

// ── 4) getCorrelation ──────────────────────────────────
function execGetCorrelation(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const tickers =
    result.slots.tickers.length >= 2
      ? result.slots.tickers
      : resolveTickers(call, result);
  if (tickers.length < 2) return { error: "need ≥2 tickers" };
  const map = getOhlcvSliceMany(tickers, period);
  // 일별 수익률로 길이 정렬
  const series: Record<string, number[]> = {};
  for (const t of tickers) {
    const bars = map.get(t);
    if (!bars || bars.length < 2) continue;
    series[t] = dailyReturns(closesOf(bars));
  }
  if (Object.keys(series).length < 2) return { error: "insufficient series" };
  return getCorrelation({ period, series });
}

// ── 5) findOutliers ────────────────────────────────────
function execFindOutliers(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const scope = (call.args.scope as string | undefined) ?? "universe";
  const metric = (call.args.metric as string | undefined) ?? "RETURN";
  const method =
    (call.args.method as "zscore" | "mad" | "iqr" | undefined) ?? "zscore";
  // metric 값을 50종목(또는 portfolio) 모두 계산
  const tickers =
    scope === "portfolio" && result.slots.tickers.length > 0
      ? result.slots.tickers
      : UNIVERSE.map((e) => e.code);
  const data: Array<{
    ticker: string;
    sector_id: string;
    sector_name: string;
    value: number;
  }> = [];
  for (const t of tickers) {
    const e = findByCode(t);
    if (!e) continue;
    const bars = getOhlcvSlice(t, "ALL");
    if (!bars) continue;
    const closes = closesOf(bars);
    let v: number | null = null;
    try {
      if (metric === "RETURN") {
        v = computeReturn(closes, mapReturnPeriod(period));
      } else if (metric === "MDD") {
        v = computeMdd(closes, mapMddPeriod(period));
      } else if (metric === "VOL") {
        v = computeVol(closes, mapVolPeriod(period));
      }
    } catch {
      v = null;
    }
    if (v != null && Number.isFinite(v)) {
      data.push({ ticker: t, sector_id: e.sector, sector_name: e.sector, value: v });
    }
  }
  return findOutliers({
    scope: scope as "universe" | "portfolio" | "sector",
    metric,
    period,
    method,
    data,
  });
}

// ── 6) getSectorHeatmap ────────────────────────────────
function execGetSectorHeatmap(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const data: Array<{
    ticker: string;
    name: string;
    sector_id: string;
    sector_name: string;
    return_pct: number;
  }> = [];
  for (const e of UNIVERSE) {
    const bars = getOhlcvSlice(e.code, "ALL");
    if (!bars) continue;
    try {
      const r = computeReturn(closesOf(bars), mapReturnPeriod(period));
      data.push({
        ticker: e.code,
        name: e.name,
        sector_id: e.sector,
        sector_name: e.sector,
        return_pct: r,
      });
    } catch {
      // skip
    }
  }
  return getSectorHeatmap({ period, data });
}

// ── 7) getSectorAggregate ──────────────────────────────
function execGetSectorAggregate(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const metric = (call.args.metric as string | undefined) ?? "RETURN";
  const data: Array<{
    ticker: string;
    sector_id: string;
    sector_name: string;
    value: number | null;
  }> = [];
  for (const e of UNIVERSE) {
    const bars = getOhlcvSlice(e.code, "ALL");
    if (!bars) continue;
    let value: number | null = null;
    try {
      const closes = closesOf(bars);
      if (metric === "RETURN") {
        value = computeReturn(closes, mapReturnPeriod(period));
      } else if (metric === "MDD") {
        value = computeMdd(closes, mapMddPeriod(period));
      } else if (metric === "VOL") {
        value = computeVol(closes, mapVolPeriod(period));
      }
    } catch {
      value = null;
    }
    data.push({
      ticker: e.code,
      sector_id: e.sector,
      sector_name: e.sector,
      value,
    });
  }
  return getSectorAggregate({ metric, period, data });
}

// ── 8) getMarketIndex ──────────────────────────────────
function execGetMarketIndex(call: ToolCall, result: RoutingResult) {
  const period = resolvePeriod(call, result.slots.period);
  const { kospi, kosdaq } = getMarketIndexSlice(period);
  // 응답 크기 줄이기 위해 close + date만
  return {
    period,
    kospi: kospi.map((b) => ({ date: b.date, close: b.close })),
    kosdaq: kosdaq.map((b) => ({ date: b.date, close: b.close })),
    summary: {
      kospi_return: kospi.length > 1 ? kospi[kospi.length - 1].close / kospi[0].close - 1 : 0,
      kosdaq_return:
        kosdaq.length > 1 ? kosdaq[kosdaq.length - 1].close / kosdaq[0].close - 1 : 0,
    },
  };
}

// ── 9) runBacktest — ADR-007 Phase A 사전 계산 결과 ─────
function execRunBacktest() {
  const summary = getSummary();
  const ranking = getRankingSorted("avg_sharpe");
  return {
    status: "cached",
    source: "stocknote_engine_precompute",
    generated_at: summary.generated_at,
    period: summary.period,
    universe_count: summary.universe_count,
    preset_count: summary.preset_count,
    samples: ranking.slice(0, 5).map((r) => ({
      id: r.key,
      name: r.preset?.name ?? r.key,
      sharpe: r.avg_sharpe,
      mdd: r.avg_mdd,
      cagr: r.avg_return,
      win_rate: r.avg_win_rate,
      alpha: r.avg_alpha,
    })),
  };
}

// ── 10) getStrategyRanking — ADR-007 Phase A 실 데이터 ──
function execGetStrategyRanking(call: ToolCall) {
  const metric = (call.args.metric as string | undefined) ?? "SHARPE";
  const direction = (call.args.direction as "DESC" | "ASC" | undefined) ?? "DESC";
  const topN = (call.args.topN as number | undefined) ?? 5;

  const summary = getSummary();
  const sortField =
    metric === "MDD" ? "avg_mdd" : metric === "RETURN" ? "avg_return" : "avg_sharpe";
  const ranked = getRankingSorted(sortField);
  const sign = direction === "ASC" ? 1 : -1;
  const adjusted =
    sortField === "avg_mdd"
      ? // MDD는 음수가 더 좋음 — 기본 ASC가 의미상 best 우선
        [...ranked].sort((a, b) => (a.avg_mdd - b.avg_mdd) * sign * -1)
      : direction === "ASC"
        ? [...ranked].reverse()
        : ranked;

  return {
    status: "cached",
    source: "stocknote_engine_precompute",
    generated_at: summary.generated_at,
    metric,
    direction,
    items: adjusted.slice(0, topN).map((r) => ({
      id: r.key,
      name: r.preset?.name ?? r.key,
      sharpe: r.avg_sharpe,
      vol: 0, // precompute 단계에선 자산 곡선 변동성 미산출 — Phase B에서 보강
      mdd: r.avg_mdd,
      return: r.avg_return,
      win_rate: r.avg_win_rate,
      alpha: r.avg_alpha,
    })),
  };
}
