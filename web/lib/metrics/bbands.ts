/**
 * BBAND(period=20, k=2) — ANALYSIS.md §3.1 (커스텀 허용)
 *
 * middle    = MA_period(close)
 * std       = stdev(close_{t−period+1}..close_t)   (population — 표준 BBAND 컨벤션)
 * upper     = middle + k × std
 * lower     = middle − k × std
 * %B        = (close − lower) / (upper − lower)
 * bandwidth = (upper − lower) / middle
 *
 * 본 함수는 가장 최근 시점의 값만 반환.
 * 데이터 요구: ≥ period.
 *
 * 주의: BBAND의 표준 stdev는 population (n divisor)이다 (Bollinger 원전).
 * 본 프로젝트의 sampleStdev (Bessel n−1)는 SHARPE/VOL용으로 별도 사용.
 */

export type BbandResult = {
  upper: number;
  middle: number;
  lower: number;
  percentB: number;
  bandwidth: number;
};

const SPEC = { period: 20, k: 2 } as const;

function populationStdev(values: readonly number[]): number {
  let sum = 0;
  for (const v of values) sum += v;
  const m = sum / values.length;
  let ss = 0;
  for (const v of values) {
    const d = v - m;
    ss += d * d;
  }
  return Math.sqrt(ss / values.length);
}

export function computeBbands(
  prices: readonly number[],
  period: number = SPEC.period,
  k: number = SPEC.k,
): BbandResult {
  if (!Number.isInteger(period) || period < 2) {
    throw new Error(`BBAND period must be integer ≥2, got ${period}`);
  }
  if (typeof k !== "number" || k <= 0 || !Number.isFinite(k)) {
    throw new Error(`BBAND k must be positive finite number, got ${k}`);
  }
  if (prices.length < period) {
    throw new Error(
      `insufficient data: BBAND needs ≥${period} prices, got ${prices.length}`,
    );
  }

  const window = prices.slice(-period);
  let sum = 0;
  for (const v of window) sum += v;
  const middle = sum / period;
  const std = populationStdev(window);
  const upper = middle + k * std;
  const lower = middle - k * std;
  const close = prices[prices.length - 1];
  const range = upper - lower;
  // range=0 (std=0) 컨벤션: %B = 0.5, bandwidth = 0
  const percentB = range === 0 ? 0.5 : (close - lower) / range;
  const bandwidth = middle === 0 ? 0 : range / middle;

  return { upper, middle, lower, percentB, bandwidth };
}
