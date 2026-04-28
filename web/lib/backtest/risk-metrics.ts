/**
 * 리스크 메트릭 — VaR / Beta / Jensen's α 단순화 (web 후처리).
 *
 * engine `calculate_metrics()`는 변경하지 않는다 (cached `results.json` 영향 차단).
 * 본 모듈은 engine `strategy_curve` + KOSPI 인덱스 일봉으로 web에서 lazy 계산.
 *
 * 정책 (Codex Round 1):
 * - VaR: 1-day Historical VaR. daily simple returns 분포의 5% / 1% percentile.
 *   UI 표기: "하위 5% 일수익률" (확률 보장 X).
 * - Beta: cov(strat_ret, kospi_ret) / var(kospi_ret). simple return.
 *   날짜 intersection만 사용 — forward-fill 금지.
 * - Jensen's α (단순화): 전체 기간 strategy_total - beta × kospi_total.
 * - 데이터 부족 가드: aligned bars < MIN_BARS 면 모두 null.
 */

const MIN_BARS = 60;

export type RiskMetrics = {
  /** VaR 95% — 일별 returns 분포의 5% percentile (음수일수록 손실 큼). */
  var95: number | null;
  /** VaR 99%. */
  var99: number | null;
  /** Beta vs benchmark. */
  beta: number | null;
  /** Jensen's α (단순화) — strategy_total - beta × benchmark_total. */
  alphaJensen: number | null;
  /** 사용된 벤치마크 라벨 (UI 표기). */
  benchmark: "KOSPI" | "KOSDAQ" | null;
  /** 정렬 후 사용된 봉 수 (신뢰도 표기용). */
  alignedBars: number;
};

export const EMPTY_RISK: RiskMetrics = {
  var95: null,
  var99: null,
  beta: null,
  alphaJensen: null,
  benchmark: null,
  alignedBars: 0,
};

/** 단순 일수익률: r_t = (p_t - p_{t-1}) / p_{t-1}. 첫 봉은 returns 없음. */
function simpleReturns(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const prev = values[i - 1];
    if (prev <= 0) continue; // 0/음수 방어
    out.push((values[i] - prev) / prev);
  }
  return out;
}

/** percentile (선형 보간). p ∈ [0, 1]. */
function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return NaN;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  const w = idx - lo;
  return sortedAsc[lo] * (1 - w) + sortedAsc[hi] * w;
}

function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  let s = 0;
  for (const x of xs) s += (x - mean) * (x - mean);
  return s / (xs.length - 1);
}

function covariance(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (xs[i] - mx) * (ys[i] - my);
  return s / (n - 1);
}

export type Curve = readonly (readonly [string, number])[];
export type BenchmarkBars = readonly { date: string; close: number }[];

/**
 * 전략 자본 곡선 + 벤치마크 일봉을 받아 리스크 메트릭 계산.
 *
 * @param strategyCurve - engine `strategy_curve` 또는 web equity 곡선.
 *   각 entry = [YYYY-MM-DD, value]. value는 자본 (KRW).
 * @param benchmark - 벤치마크 일봉 (KOSPI 권장). 정렬 ASC 가정.
 * @param benchmarkLabel - UI 표기용 ("KOSPI" / "KOSDAQ").
 */
export function computeRiskMetrics(
  strategyCurve: Curve,
  benchmark: BenchmarkBars,
  benchmarkLabel: "KOSPI" | "KOSDAQ" = "KOSPI",
): RiskMetrics {
  if (!strategyCurve || strategyCurve.length < MIN_BARS) return EMPTY_RISK;
  if (!benchmark || benchmark.length < MIN_BARS) return EMPTY_RISK;

  // intersection by date — forward-fill X.
  const benchByDate = new Map<string, number>();
  for (const b of benchmark) benchByDate.set(b.date, b.close);

  const stratPoints: { date: string; value: number; bench: number }[] = [];
  for (const [date, value] of strategyCurve) {
    const bench = benchByDate.get(date);
    if (bench == null) continue;
    if (!Number.isFinite(value) || !Number.isFinite(bench)) continue;
    if (value <= 0 || bench <= 0) continue;
    stratPoints.push({ date, value, bench });
  }

  if (stratPoints.length < MIN_BARS) {
    return { ...EMPTY_RISK, benchmark: benchmarkLabel, alignedBars: stratPoints.length };
  }

  const stratValues = stratPoints.map((p) => p.value);
  const benchValues = stratPoints.map((p) => p.bench);
  const stratReturns = simpleReturns(stratValues);
  const benchReturns = simpleReturns(benchValues);

  // VaR — sorted asc → 5%, 1% percentile.
  const sorted = [...stratReturns].sort((a, b) => a - b);
  const var95 = percentile(sorted, 0.05);
  const var99 = percentile(sorted, 0.01);

  // Beta.
  const benchVar = variance(benchReturns);
  const beta =
    benchVar > 0 ? covariance(stratReturns, benchReturns) / benchVar : null;

  // Jensen's α — 단순화: 총 기간 수익률 차이.
  const stratTotal = (stratValues[stratValues.length - 1] - stratValues[0]) / stratValues[0];
  const benchTotal = (benchValues[benchValues.length - 1] - benchValues[0]) / benchValues[0];
  const alphaJensen = beta != null ? stratTotal - beta * benchTotal : null;

  return {
    var95: Number.isFinite(var95) ? var95 : null,
    var99: Number.isFinite(var99) ? var99 : null,
    beta: beta != null && Number.isFinite(beta) ? beta : null,
    alphaJensen:
      alphaJensen != null && Number.isFinite(alphaJensen) ? alphaJensen : null,
    benchmark: benchmarkLabel,
    alignedBars: stratPoints.length,
  };
}
