/**
 * STOCH(kPeriod=14, kSmooth=3, dSmooth=3) — ANALYSIS.md §3.1 (커스텀 허용)
 *
 * high_n  = max(high_t .. high_{t-n+1})
 * low_n   = min(low_t  .. low_{t-n+1})
 * %K_raw  = 100 × (close_t − low_n) / (high_n − low_n)
 *           range = 0 이면 50 (중립 컨벤션)
 * %K      = SMA_kSmooth(%K_raw)
 * %D      = SMA_dSmooth(%K)
 *
 * 데이터 요구: kPeriod + kSmooth − 1 + dSmooth − 1 = 14+3+3−2 = 18 (사양).
 */

import { smaSeries } from "./_math";

export type Bar = { high: number; low: number; close: number };
export type StochResult = { k: number; d: number };

const SPEC = { kPeriod: 14, kSmooth: 3, dSmooth: 3 } as const;

export function computeStoch(
  bars: readonly Bar[],
  kPeriod: number = SPEC.kPeriod,
  kSmooth: number = SPEC.kSmooth,
  dSmooth: number = SPEC.dSmooth,
): StochResult {
  for (const [name, v] of [
    ["kPeriod", kPeriod],
    ["kSmooth", kSmooth],
    ["dSmooth", dSmooth],
  ] as const) {
    if (!Number.isInteger(v) || v < 1) {
      throw new Error(`STOCH ${name} must be positive integer, got ${v}`);
    }
  }
  const minNeeded = kPeriod + kSmooth - 1 + dSmooth - 1;
  if (bars.length < minNeeded) {
    throw new Error(
      `insufficient data: STOCH needs ≥${minNeeded} bars, got ${bars.length}`,
    );
  }

  // 1) %K_raw 시리즈 (인덱스 kPeriod-1 부터)
  const rawK: number[] = [];
  for (let t = kPeriod - 1; t < bars.length; t++) {
    let hi = bars[t - kPeriod + 1].high;
    let lo = bars[t - kPeriod + 1].low;
    for (let j = t - kPeriod + 2; j <= t; j++) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    const range = hi - lo;
    rawK.push(range === 0 ? 50 : (100 * (bars[t].close - lo)) / range);
  }

  // 2) %K = SMA(rawK, kSmooth)
  const kSeries = smaSeries(rawK, kSmooth);

  // 3) %D = SMA(%K, dSmooth)
  const dSeries = smaSeries(kSeries, dSmooth);

  return {
    k: kSeries[kSeries.length - 1],
    d: dSeries[dSeries.length - 1],
  };
}
