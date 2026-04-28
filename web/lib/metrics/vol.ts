/**
 * VOL(period) — ANALYSIS.md §3.2
 *
 * VOL_30D = stdev(daily_return over 30) × 100              (일간 %)
 * VOL_ANN = stdev(daily_return over period) × sqrt(252) × 100  (연환산 %)
 *
 * 데이터 요구: period의 50% 이상 또는 ≥30 returns 중 큰 쪽.
 * 검증: §13 V7 VOL_ANN < 500% — reject.
 */

import { dailyReturns, sampleStdev } from "./_math";

export type VolPeriod = "30D" | "3M" | "1Y" | "ALL";

const PERIOD_DAYS: Record<Exclude<VolPeriod, "ALL">, number> = {
  "30D": 30,
  "3M": 66,
  "1Y": 252,
};

const MIN_RETURNS = 30;
const ALLOWED: ReadonlyArray<VolPeriod> = ["30D", "3M", "1Y", "ALL"];
const SQRT_252 = Math.sqrt(252);
const V7_REJECT_PCT = 500;

export function computeVol(
  prices: readonly number[],
  period: VolPeriod,
): number {
  if (!ALLOWED.includes(period)) {
    throw new Error(`invalid period: ${period}`);
  }

  const allReturns = dailyReturns(prices);

  let windowReturns: number[];
  if (period === "ALL") {
    if (allReturns.length < MIN_RETURNS) {
      throw new Error(
        `insufficient data: ALL needs ≥${MIN_RETURNS} returns, got ${allReturns.length}`,
      );
    }
    windowReturns = allReturns;
  } else {
    const n = PERIOD_DAYS[period];
    const minReturns = Math.max(Math.floor(n * 0.5), MIN_RETURNS);
    if (allReturns.length < minReturns) {
      throw new Error(
        `insufficient data: ${period} needs ≥${minReturns} returns, got ${allReturns.length}`,
      );
    }
    windowReturns = allReturns.slice(-Math.min(n, allReturns.length));
  }

  const std = sampleStdev(windowReturns);
  const result = period === "30D" ? std * 100 : std * SQRT_252 * 100;

  if (period !== "30D" && result >= V7_REJECT_PCT) {
    throw new Error(
      `V7 implausible VOL: ${period} returned ${result.toFixed(2)}% (reject ≥${V7_REJECT_PCT}%)`,
    );
  }

  return result;
}
