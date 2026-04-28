/**
 * MDD(period) Maximum Drawdown — ANALYSIS.md §3.2
 *
 * rolling_max_t = max(close_0..close_t)  (period 윈도우 내)
 * drawdown_t    = (close_t − rolling_max_t) / rolling_max_t
 * MDD           = min(drawdown_t)        (음수)
 *
 * 허용 period: 3M / 1Y / ALL.
 * 데이터 요구: period의 50% 이상.
 * 검증: §13 V2 MDD ≤ 0 (구조적 보장).
 */

export type MddPeriod = "3M" | "1Y" | "ALL";

const PERIOD_DAYS: Record<Exclude<MddPeriod, "ALL">, number> = {
  "3M": 66,
  "1Y": 252,
};

const ALLOWED: ReadonlyArray<MddPeriod> = ["3M", "1Y", "ALL"];

export function computeMdd(
  prices: readonly number[],
  period: MddPeriod,
): number {
  if (!ALLOWED.includes(period)) {
    throw new Error(`invalid period: ${period}`);
  }

  let window: readonly number[];
  if (period === "ALL") {
    if (prices.length < 2) {
      throw new Error(
        `insufficient data: ALL needs ≥2 prices, got ${prices.length}`,
      );
    }
    window = prices;
  } else {
    const n = PERIOD_DAYS[period];
    const minPrices = Math.max(Math.floor(n * 0.5), 2);
    if (prices.length < minPrices) {
      throw new Error(
        `insufficient data: ${period} needs ≥${minPrices} prices, got ${prices.length}`,
      );
    }
    window = prices.slice(-Math.min(n, prices.length));
  }

  let rollingMax = window[0];
  let mdd = 0;
  for (let i = 0; i < window.length; i++) {
    const p = window[i];
    if (p > rollingMax) rollingMax = p;
    if (rollingMax === 0) {
      throw new Error(`zero rolling max at index ${i}`);
    }
    const dd = (p - rollingMax) / rollingMax;
    if (dd < mdd) mdd = dd;
  }
  return mdd;
}
