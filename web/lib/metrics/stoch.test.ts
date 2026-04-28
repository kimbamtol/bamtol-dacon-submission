import { describe, it, expect } from "vitest";
import { computeStoch, type Bar } from "./stoch";

/**
 * 사양: ANALYSIS.md §3.1 STOCH(14-3-3)
 *   %K_raw = 100 × (close - low_n) / (high_n - low_n)
 *   %K = SMA_3(%K_raw), %D = SMA_3(%K)
 */
const flat = (n: number, hi = 110, lo = 90, close = 100): Bar[] =>
  Array.from({ length: n }, () => ({ high: hi, low: lo, close }));

describe("computeStoch (ANALYSIS §3.1)", () => {
  it("close가 항상 high → %K = 100", () => {
    const bars = flat(20, 100, 80, 100); // close == high
    const r = computeStoch(bars);
    expect(r.k).toBeCloseTo(100, 6);
    expect(r.d).toBeCloseTo(100, 6);
  });

  it("close가 항상 low → %K = 0", () => {
    const bars = flat(20, 100, 80, 80);
    const r = computeStoch(bars);
    expect(r.k).toBeCloseTo(0, 6);
    expect(r.d).toBeCloseTo(0, 6);
  });

  it("range=0 (high=low=close) → %K = 50 (중립)", () => {
    const bars = flat(20, 100, 100, 100);
    const r = computeStoch(bars);
    expect(r.k).toBeCloseTo(50, 6);
  });

  it("close 중간 → %K = 50", () => {
    const bars = flat(20, 100, 80, 90); // (90-80)/(100-80) = 0.5 → 50
    const r = computeStoch(bars);
    expect(r.k).toBeCloseTo(50, 6);
  });

  it("커스텀 (7, 2, 2) — 최소 9 bars", () => {
    const bars = flat(15, 100, 80, 100);
    const r = computeStoch(bars, 7, 2, 2);
    expect(r.k).toBeCloseTo(100, 6);
  });

  it("insufficient → throws", () => {
    expect(() => computeStoch(flat(5))).toThrow(/insufficient/);
  });

  it("0 또는 음수 파라미터 → throws", () => {
    expect(() => computeStoch(flat(20), 0)).toThrow(/positive integer/);
  });
});
