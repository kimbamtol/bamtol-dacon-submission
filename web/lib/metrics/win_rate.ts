/**
 * WIN_RATE — ANALYSIS.md §3.3 (백테스트 strategy 전용)
 *
 * WIN_RATE = 수익 종결 거래 수 / 전체 종결 거래 수
 *   양수 pnl = 승, 0 또는 음수 pnl = 비승 (승률에 미포함)
 *   ≥30 거래 필요 (§11 T7).
 *
 * 검증: §13 V8 ∈ [0, 1].
 * 표시: 호출자가 ×100 + "%" (저장값은 비율).
 */

const MIN_TRADES = 30;

export function computeWinRate(pnls: readonly number[]): number {
  if (pnls.length < MIN_TRADES) {
    throw new Error(
      `insufficient trades: WIN_RATE needs ≥${MIN_TRADES}, got ${pnls.length}`,
    );
  }
  let wins = 0;
  for (const p of pnls) {
    if (p > 0) wins += 1;
  }
  const result = wins / pnls.length;
  if (result < 0 || result > 1) {
    throw new Error(`V8 violation: WIN_RATE ${result} out of [0, 1]`);
  }
  return result;
}
