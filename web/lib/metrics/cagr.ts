/**
 * CAGR (period=ALL 고정) — ANALYSIS.md §3.3
 *
 * N_years = N / 252                  (N = 가격 관측 개수 = prices.length)
 * CAGR    = (close_T / close_0)^(1/N_years) − 1
 *
 * 252개 일별 close = 1년으로 간주 (관측 개수 기준, 간격 수 X).
 * Codex 검토 (2026-04-27)에서 본 컨벤션 확정.
 *
 * 데이터 요구: 최소 60거래일 (3개월). 미만 거부.
 */

const MIN_TRADING_DAYS = 60;
const TRADING_DAYS_PER_YEAR = 252;

export function computeCagr(prices: readonly number[]): number {
  if (prices.length < MIN_TRADING_DAYS) {
    throw new Error(
      `insufficient data: CAGR needs ≥${MIN_TRADING_DAYS} prices, got ${prices.length}`,
    );
  }
  const start = prices[0];
  const end = prices[prices.length - 1];
  if (start <= 0) {
    throw new Error("invalid start price: must be > 0");
  }
  if (end <= 0) {
    throw new Error("invalid end price: must be > 0 (CAGR undefined for ≤0)");
  }
  const nYears = prices.length / TRADING_DAYS_PER_YEAR;
  return Math.pow(end / start, 1 / nYears) - 1;
}
