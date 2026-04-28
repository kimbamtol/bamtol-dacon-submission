/**
 * RETURN(period) — ANALYSIS.md §3.3
 *
 * RETURN_period = close_t / close_{t-N} - 1
 * N: 1W=5 / 1M=22 / 3M=66 / 1Y=252 거래일 (§2)
 *
 * V4 합리성 (§13): 1Y |x|>3 / 3M >1.5 / 1M >1.0 / 1W >0.5 — warn,
 *                  2배 초과 → reject (throw).
 */

export type ReturnPeriod = "1W" | "1M" | "3M" | "1Y";

const PERIOD_DAYS: Record<ReturnPeriod, number> = {
  "1W": 5,
  "1M": 22,
  "3M": 66,
  "1Y": 252,
};

const V4_REJECT: Record<ReturnPeriod, number> = {
  "1W": 1.0, // warn 0.5 × 2
  "1M": 2.0, // warn 1.0 × 2
  "3M": 3.0, // warn 1.5 × 2
  "1Y": 6.0, // warn 3.0 × 2
};

export function computeReturn(
  prices: readonly number[],
  period: ReturnPeriod,
): number {
  const n = PERIOD_DAYS[period];
  if (n === undefined) {
    throw new Error(`invalid period: ${period}`);
  }
  if (prices.length < n + 1) {
    throw new Error(
      `insufficient data: need ${n + 1} prices for ${period}, got ${prices.length}`,
    );
  }
  const t = prices.length - 1;
  const base = prices[t - n];
  const close = prices[t];
  if (base === 0) {
    throw new Error("invalid base price: 0");
  }
  const result = close / base - 1;
  if (Math.abs(result) > V4_REJECT[period]) {
    throw new Error(
      `V4 implausible RETURN: ${period} returned ${result.toFixed(4)} (reject threshold ±${V4_REJECT[period]})`,
    );
  }
  return result;
}
