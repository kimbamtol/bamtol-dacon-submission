/**
 * MOMENTUM_60D — ANALYSIS.md §3.3
 *
 * MOMENTUM_60D = close_t / close_{t−60} − 1
 *
 * 커스텀: `days` 인자로 N일 모멘텀 (기본 60). 사양은 60일 고정이지만
 *         커스텀 호출은 V4 합리성을 우회한다 (사용자 책임).
 */

const SPEC_DAYS = 60;

export function computeMomentum(
  prices: readonly number[],
  days: number = SPEC_DAYS,
): number {
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(`days must be positive integer, got ${days}`);
  }
  if (prices.length < days + 1) {
    throw new Error(
      `insufficient data: MOMENTUM(${days}) needs ${days + 1} prices, got ${prices.length}`,
    );
  }
  const t = prices.length - 1;
  const base = prices[t - days];
  if (base === 0) {
    throw new Error("invalid base price: 0");
  }
  return prices[t] / base - 1;
}
