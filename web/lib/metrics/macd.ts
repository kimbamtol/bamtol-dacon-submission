/**
 * MACD(fast=12, slow=26, signal=9) — ANALYSIS.md §3.1 (커스텀 파라미터 허용)
 *
 * EMA_n(x_t) = α × x_t + (1−α) × EMA_n(x_{t−1}),  α = 2/(n+1)
 * MACD_line = EMA_fast(close) − EMA_slow(close)
 * Signal    = EMA_signal(MACD_line)
 * Histogram = MACD_line − Signal
 *
 * 본 함수는 마지막(가장 최근) 값만 반환. 시리즈는 `*Series` 변형에서 (TBD).
 * 데이터 요구: 최소 slow + signal − 1 (안정화 마진 포함, 사양은 35).
 */

import { ema } from "./_math";

export type MacdResult = {
  macd: number;
  signal: number;
  histogram: number;
};

const SPEC = { fast: 12, slow: 26, signal: 9 } as const;

export function computeMacd(
  prices: readonly number[],
  fast: number = SPEC.fast,
  slow: number = SPEC.slow,
  signal: number = SPEC.signal,
): MacdResult {
  for (const [name, v] of [
    ["fast", fast],
    ["slow", slow],
    ["signal", signal],
  ] as const) {
    if (!Number.isInteger(v) || v < 1) {
      throw new Error(`MACD ${name} must be positive integer, got ${v}`);
    }
  }
  if (fast >= slow) {
    throw new Error(`MACD fast(${fast}) must be < slow(${slow})`);
  }
  const minNeeded = slow + signal - 1;
  if (prices.length < minNeeded) {
    throw new Error(
      `insufficient data: MACD needs ≥${minNeeded} prices, got ${prices.length}`,
    );
  }

  // EMA fast — 길이 N − fast + 1, 시작 인덱스 (fast − 1)
  // EMA slow — 길이 N − slow + 1, 시작 인덱스 (slow − 1)
  // MACD line은 slow 시작 인덱스부터 정렬: emaFast의 (slow − fast)부터 사용
  const emaFast = ema(prices, fast);
  const emaSlow = ema(prices, slow);
  const offset = slow - fast;
  const macdLine: number[] = [];
  for (let i = 0; i < emaSlow.length; i++) {
    macdLine.push(emaFast[i + offset] - emaSlow[i]);
  }

  // Signal = EMA(macdLine, signal)
  const signalSeries = ema(macdLine, signal);
  const macdAligned = macdLine.slice(signal - 1);

  const lastMacd = macdAligned[macdAligned.length - 1];
  const lastSignal = signalSeries[signalSeries.length - 1];
  return {
    macd: lastMacd,
    signal: lastSignal,
    histogram: lastMacd - lastSignal,
  };
}
