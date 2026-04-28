/**
 * RSI(period) — ANALYSIS.md §3.1 (14일 고정 / 본 구현은 커스텀 period 허용)
 *
 * gain_t = max(close_t − close_{t-1}, 0)
 * loss_t = max(close_{t-1} − close_t, 0)
 *
 * Wilder smoothing:
 *   x_n      = SMA_n(첫 n개)               (초기값)
 *   x_t      = (x_{t-1} × (n-1) + new) / n  (이후)
 *
 * RS  = avg_gain / avg_loss
 * RSI = 100 − 100/(1 + RS)        (avg_loss=0 이면 RSI=100)
 *
 * 검증: §13 V1 RSI ∈ [0, 100].
 * 데이터 요구: ≥ period + 1 거래일.
 */

const SPEC_PERIOD = 14;

export function computeRsi(
  prices: readonly number[],
  period: number = SPEC_PERIOD,
): number {
  if (!Number.isInteger(period) || period < 2) {
    throw new Error(`RSI period must be integer ≥2, got ${period}`);
  }
  if (prices.length < period + 1) {
    throw new Error(
      `insufficient data: RSI(${period}) needs ${period + 1} prices, got ${prices.length}`,
    );
  }

  // 1) 일별 gain/loss
  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }

  // 2) 초기 SMA(첫 period개)
  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

  // 3) Wilder smoothing (period 이후)
  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
  }

  // 4) RSI
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  const rsi = 100 - 100 / (1 + rs);

  if (rsi < 0 || rsi > 100) {
    throw new Error(`V1 violation: RSI ${rsi} out of [0, 100]`);
  }
  return rsi;
}
