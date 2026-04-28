/**
 * 수치 헬퍼 — VOL/SHARPE/MDD 등에서 재사용.
 * 사양 출처: ANALYSIS.md §3.2 daily_return·stdev 정의.
 */

export function mean(values: readonly number[]): number {
  if (values.length === 0) {
    throw new Error("mean of empty array");
  }
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Bessel correction (n-1) — 표본 표준편차. */
export function sampleStdev(values: readonly number[]): number {
  if (values.length < 2) {
    throw new Error("sampleStdev needs at least 2 values");
  }
  const m = mean(values);
  let ss = 0;
  for (const v of values) {
    const d = v - m;
    ss += d * d;
  }
  return Math.sqrt(ss / (values.length - 1));
}

/** daily_return_t = (close_t − close_{t-1}) / close_{t-1}. 길이 = prices.length − 1. */
export function dailyReturns(prices: readonly number[]): number[] {
  if (prices.length < 2) {
    throw new Error("dailyReturns needs at least 2 prices");
  }
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1];
    if (prev === 0) {
      throw new Error(`zero price at index ${i - 1}`);
    }
    out.push((prices[i] - prev) / prev);
  }
  return out;
}

/**
 * EMA(period) — α = 2/(period+1), 초기값 SMA(첫 period개).
 * 사양: ANALYSIS.md §3.1 MACD.
 * 반환 길이 = values.length − period + 1.
 */
export function ema(values: readonly number[], period: number): number[] {
  if (period < 1 || !Number.isInteger(period)) {
    throw new Error(`ema period must be positive integer, got ${period}`);
  }
  if (values.length < period) {
    throw new Error(`ema needs ≥${period} values, got ${values.length}`);
  }
  const alpha = 2 / (period + 1);
  let prev = mean(values.slice(0, period));
  const out: number[] = [prev];
  for (let i = period; i < values.length; i++) {
    prev = alpha * values[i] + (1 - alpha) * prev;
    out.push(prev);
  }
  return out;
}

/**
 * SMA series — 슬라이딩 윈도우 평균. 반환 길이 = values.length − period + 1.
 * 사양: ANALYSIS.md §3.1 MA20·MA60·STOCH·BBAND middle.
 */
export function smaSeries(
  values: readonly number[],
  period: number,
): number[] {
  if (period < 1 || !Number.isInteger(period)) {
    throw new Error(`smaSeries period must be positive integer, got ${period}`);
  }
  if (values.length < period) {
    throw new Error(
      `smaSeries needs ≥${period} values, got ${values.length}`,
    );
  }
  const out: number[] = [];
  let windowSum = 0;
  for (let i = 0; i < period; i++) windowSum += values[i];
  out.push(windowSum / period);
  for (let i = period; i < values.length; i++) {
    windowSum += values[i] - values[i - period];
    out.push(windowSum / period);
  }
  return out;
}

/** 중앙값 — n 짝수면 두 중앙값의 평균. */
export function median(values: readonly number[]): number {
  if (values.length === 0) {
    throw new Error("median of empty array");
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n % 2 === 1) return sorted[(n - 1) / 2];
  return (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

/** Median Absolute Deviation — MAD = median(|x_i − median(x)|). */
export function mad(values: readonly number[]): number {
  const m = median(values);
  const devs = values.map((v) => Math.abs(v - m));
  return median(devs);
}

/**
 * Tukey 분위수 (R method 7, 선형 보간) — Q1·Q3·IQR.
 * h = p × (n−1), Q = sorted[floor(h)] + frac × (sorted[ceil(h)] − sorted[floor(h)]).
 */
export function quartiles(values: readonly number[]): {
  q1: number;
  q3: number;
  iqr: number;
} {
  if (values.length < 2) {
    throw new Error("quartiles needs ≥2 values");
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const at = (p: number): number => {
    const h = p * (n - 1);
    const lo = Math.floor(h);
    const hi = Math.ceil(h);
    return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
  };
  const q1 = at(0.25);
  const q3 = at(0.75);
  return { q1, q3, iqr: q3 - q1 };
}

/**
 * Pearson 상관계수 — ρ(A, B) = cov / (σ_A · σ_B). 길이 일치 필수.
 * std=0 (분산 없음) → NaN 반환 (correlation undefined — 0은 "무상관"으로 오독되므로 NaN 채택).
 * Codex 검토 2026-04-27에서 silent corruption 회피 위해 NaN으로 변경.
 */
export function pearson(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) {
    throw new Error(
      `pearson length mismatch: a=${a.length} b=${b.length}`,
    );
  }
  if (a.length < 2) {
    throw new Error("pearson needs ≥2 paired values");
  }
  const mA = mean(a);
  const mB = mean(b);
  let sumAB = 0;
  let sumAA = 0;
  let sumBB = 0;
  for (let i = 0; i < a.length; i++) {
    const dA = a[i] - mA;
    const dB = b[i] - mB;
    sumAB += dA * dB;
    sumAA += dA * dA;
    sumBB += dB * dB;
  }
  const denom = Math.sqrt(sumAA * sumBB);
  if (denom === 0) return NaN;
  return sumAB / denom;
}
