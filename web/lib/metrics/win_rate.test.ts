import { describe, it, expect } from "vitest";
import { computeWinRate } from "./win_rate";

/**
 * 사양: ANALYSIS.md §3.3 WIN_RATE
 *   양수 pnl = 승, 0 또는 음수 = 비승.
 *   ≥30 거래 필수.
 *   V8: ∈ [0, 1].
 */
describe("computeWinRate (ANALYSIS §3.3)", () => {
  it("60 거래, 30 승 → 0.5", () => {
    const pnls = [
      ...Array(30).fill(100),
      ...Array(30).fill(-50),
    ];
    expect(computeWinRate(pnls)).toBe(0.5);
  });

  it("30 거래, 모두 승 → 1.0", () => {
    expect(computeWinRate(Array(30).fill(10))).toBe(1.0);
  });

  it("30 거래, 모두 패 → 0.0", () => {
    expect(computeWinRate(Array(30).fill(-10))).toBe(0);
  });

  it("0 pnl은 비승으로 간주", () => {
    const pnls = [
      ...Array(15).fill(100),
      ...Array(15).fill(0),
    ];
    expect(computeWinRate(pnls)).toBe(0.5);
  });

  it("29 거래 → throws", () => {
    expect(() => computeWinRate(Array(29).fill(10))).toThrow(/insufficient/);
  });

  it("빈 배열 → throws", () => {
    expect(() => computeWinRate([])).toThrow(/insufficient/);
  });
});
