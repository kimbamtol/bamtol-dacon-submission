/**
 * MA(period) — ANALYSIS.md §3.1 MA20·MA60
 *
 * MA_n_t = (close_t + ... + close_{t-n+1}) / n
 *
 * 사양은 MA20·MA60 (period 20·60 고정)이지만 본 구현은 임의 period 허용.
 * 호출자는 spec 외 period에 대한 해석 책임.
 */

export function computeMa(
  prices: readonly number[],
  period: number,
): number {
  if (!Number.isInteger(period) || period < 1) {
    throw new Error(`MA period must be positive integer, got ${period}`);
  }
  if (prices.length < period) {
    throw new Error(
      `insufficient data: MA(${period}) needs ${period} prices, got ${prices.length}`,
    );
  }
  let sum = 0;
  for (let i = prices.length - period; i < prices.length; i++) {
    sum += prices[i];
  }
  return sum / period;
}

export const computeMa20 = (prices: readonly number[]) => computeMa(prices, 20);
export const computeMa60 = (prices: readonly number[]) => computeMa(prices, 60);
