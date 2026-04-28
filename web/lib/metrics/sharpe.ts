/**
 * SHARPE(period) — ANALYSIS.md §3.2
 *
 * SHARPE = (mean_d − r_f / 252) × sqrt(252) / std_d
 *        = mean_d × sqrt(252) / std_d   (r_f = 0)
 *
 * r_f는 연율 무위험수익률. 본 프로젝트 기본 0 (ADR-004 / §1).
 * 허용 period: 3M / 1Y / ALL.
 * 검증: §13 V3 |x| > 10 → reject.
 */

import { dailyReturns, mean, sampleStdev } from "./_math";

export type SharpePeriod = "3M" | "1Y" | "ALL";

const MIN_RETURNS: Record<SharpePeriod, number> = {
  "3M": 66,
  "1Y": 252,
  ALL: 60,
};

const PERIOD_DAYS: Record<Exclude<SharpePeriod, "ALL">, number> = {
  "3M": 66,
  "1Y": 252,
};

const ALLOWED: ReadonlyArray<SharpePeriod> = ["3M", "1Y", "ALL"];
const SQRT_252 = Math.sqrt(252);
const V3_REJECT = 10;

export function computeSharpe(
  prices: readonly number[],
  period: SharpePeriod,
  rf = 0,
): number {
  if (!ALLOWED.includes(period)) {
    throw new Error(`invalid period: ${period}`);
  }

  const allReturns = dailyReturns(prices);
  const minReq = MIN_RETURNS[period];
  if (allReturns.length < minReq) {
    throw new Error(
      `insufficient data: ${period} needs ≥${minReq} returns, got ${allReturns.length}`,
    );
  }

  const window =
    period === "ALL"
      ? allReturns
      : allReturns.slice(-PERIOD_DAYS[period]);

  const meanD = mean(window);
  const stdD = sampleStdev(window);

  if (stdD === 0) {
    throw new Error("zero stdev — SHARPE undefined");
  }

  const result = ((meanD - rf / 252) * SQRT_252) / stdD;

  if (Math.abs(result) > V3_REJECT) {
    throw new Error(
      `V3 implausible SHARPE: ${result.toFixed(4)} (reject |x|>${V3_REJECT})`,
    );
  }

  return result;
}
