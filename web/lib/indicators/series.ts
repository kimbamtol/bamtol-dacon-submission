/**
 * 차트 오버레이/서브패널용 series 산출기.
 *
 * lib/metrics/* 는 "마지막 시점 스칼라"만 반환(ANALYSIS.md 사양).
 * 차트 오버레이는 시점별 시계열이 필요하므로 본 모듈이 series 버전을 책임진다.
 *
 * 결과 길이는 입력 prices.length 와 동일. 워밍업 구간은 `null`로 채워
 * 차트 라이브러리가 누락 봉을 자연스럽게 처리하도록 한다.
 *
 * 알고리즘은 lib/metrics/* 와 동일 — Wilder smoothing(RSI), 12-26-9 EMA(MACD),
 * 14-3-3 SMA(STOCH), MA20·population stdev(BBAND).
 */

import { ema, smaSeries } from "../metrics/_math";

export type Bar = {
  open: number;
  high: number;
  low: number;
  close: number;
};

/** SMA(period) — 길이 prices.length, 워밍업 null. */
export function smaPadded(
  prices: readonly number[],
  period: number,
): (number | null)[] {
  if (prices.length < period) {
    return Array.from({ length: prices.length }, () => null);
  }
  const out: (number | null)[] = new Array(prices.length).fill(null);
  let windowSum = 0;
  for (let i = 0; i < period; i++) windowSum += prices[i];
  out[period - 1] = windowSum / period;
  for (let i = period; i < prices.length; i++) {
    windowSum += prices[i] - prices[i - period];
    out[i] = windowSum / period;
  }
  return out;
}

/** EMA(period) — 길이 prices.length, 워밍업 null. */
export function emaPadded(
  prices: readonly number[],
  period: number,
): (number | null)[] {
  if (prices.length < period) {
    return Array.from({ length: prices.length }, () => null);
  }
  const series = ema(prices, period);
  // ema 결과 길이 = prices.length - period + 1, 첫 값은 prices[0..period-1]의 SMA
  const out: (number | null)[] = new Array(prices.length).fill(null);
  for (let i = 0; i < series.length; i++) {
    out[period - 1 + i] = series[i];
  }
  return out;
}

/** RSI(period) — Wilder, 길이 prices.length, 첫 period개는 null. */
export function rsiSeries(
  prices: readonly number[],
  period: number = 14,
): (number | null)[] {
  const out: (number | null)[] = new Array(prices.length).fill(null);
  if (prices.length < period + 1) return out;

  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }

  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    out[i + 1] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export type MacdPoint = {
  macd: number;
  signal: number;
  hist: number;
};

/** MACD(12, 26, 9) — 길이 prices.length, signal 산출 전은 null. */
export function macdSeries(
  prices: readonly number[],
  fast = 12,
  slow = 26,
  signalP = 9,
): (MacdPoint | null)[] {
  const out: (MacdPoint | null)[] = new Array(prices.length).fill(null);
  // 첫 signal 시점은 idx (slow-1) + (signalP-1) = slow + signalP - 2.
  // 최소 길이는 slow + signalP - 1. 이후 macdNonNull.length < signalP 검사가
  // 더 정밀하게 처리한다.
  if (prices.length < slow + signalP - 1) return out;

  const fastE = emaPadded(prices, fast);
  const slowE = emaPadded(prices, slow);
  // MACD line: fastEma - slowEma. 둘 다 채워진 인덱스부터.
  const macdLine: (number | null)[] = new Array(prices.length).fill(null);
  for (let i = 0; i < prices.length; i++) {
    const f = fastE[i];
    const s = slowE[i];
    if (f != null && s != null) macdLine[i] = f - s;
  }

  // signal: macdLine 의 EMA(9). null이 아닌 첫 인덱스부터 시작.
  const firstIdx = macdLine.findIndex((v) => v != null);
  if (firstIdx < 0) return out;
  const macdNonNull = macdLine.slice(firstIdx).filter((v): v is number => v != null);
  if (macdNonNull.length < signalP) return out;
  const signalE = ema(macdNonNull, signalP);
  // signalE 길이 = macdNonNull.length - signalP + 1
  for (let j = 0; j < signalE.length; j++) {
    const idx = firstIdx + signalP - 1 + j;
    const m = macdLine[idx];
    if (m == null) continue;
    out[idx] = { macd: m, signal: signalE[j], hist: m - signalE[j] };
  }
  return out;
}

export type StochPoint = { k: number; d: number };

/** STOCH(14, 3, 3) — fast %K = 14, slow %K = SMA(fast %K, 3), %D = SMA(slow %K, 3). */
export function stochSeries(
  bars: readonly Bar[],
  kPeriod = 14,
  smoothK = 3,
  dPeriod = 3,
): (StochPoint | null)[] {
  const n = bars.length;
  const out: (StochPoint | null)[] = new Array(n).fill(null);
  if (n < kPeriod) return out;

  // fast %K series, 길이 = n - kPeriod + 1
  const fast: number[] = [];
  for (let i = kPeriod - 1; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    const denom = hi - lo;
    fast.push(denom === 0 ? 50 : ((bars[i].close - lo) / denom) * 100);
  }
  if (fast.length < smoothK) return out;

  // slow %K = SMA(fast, smoothK)
  const slowK = smaSeries(fast, smoothK); // length = fast.length - smoothK + 1
  if (slowK.length < dPeriod) return out;

  // %D = SMA(slowK, dPeriod)
  const d = smaSeries(slowK, dPeriod); // length = slowK.length - dPeriod + 1

  // d[j] 의 종가 인덱스 = (kPeriod-1) + (smoothK-1) + (dPeriod-1) + j
  const startIdx = kPeriod - 1 + smoothK - 1 + dPeriod - 1;
  for (let j = 0; j < d.length; j++) {
    const idx = startIdx + j;
    const slowKIdx = j + dPeriod - 1; // d[j] 의 마지막 slowK 인덱스
    out[idx] = { k: slowK[slowKIdx], d: d[j] };
  }
  return out;
}

export type BbandPoint = { upper: number; middle: number; lower: number };

/** BBAND(20, 2) — population stdev (ANALYSIS.md §3.1). */
export function bbandsSeries(
  prices: readonly number[],
  period = 20,
  k = 2,
): (BbandPoint | null)[] {
  const n = prices.length;
  const out: (BbandPoint | null)[] = new Array(n).fill(null);
  if (n < period) return out;

  for (let i = period - 1; i < n; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += prices[j];
    const m = sum / period;
    let sqDev = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = prices[j] - m;
      sqDev += d * d;
    }
    const sd = Math.sqrt(sqDev / period);
    out[i] = { upper: m + k * sd, middle: m, lower: m - k * sd };
  }
  return out;
}
