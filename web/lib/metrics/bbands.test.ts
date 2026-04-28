import { describe, it, expect } from "vitest";
import { computeBbands } from "./bbands";

/**
 * 사양: ANALYSIS.md §3.1 BBAND(20, 2)
 *   middle = MA20(close)
 *   upper/lower = middle ± k × stdev
 *   %B = (close − lower) / (upper − lower)
 *   bandwidth = (upper − lower) / middle
 */
describe("computeBbands (ANALYSIS §3.1)", () => {
  it("상수 가격 → upper = middle = lower, %B = 0.5, bandwidth = 0", () => {
    const r = computeBbands(Array(20).fill(100));
    expect(r.middle).toBe(100);
    expect(r.upper).toBe(100);
    expect(r.lower).toBe(100);
    expect(r.percentB).toBe(0.5);
    expect(r.bandwidth).toBe(0);
  });

  it("상승 후 상수 — 마지막 close가 upper에 가까움 → %B > 0.5", () => {
    // 처음 10개: 변동, 끝 10개: 동일 → close가 평균 위
    const prices = [
      ...Array(10).fill(80),
      ...Array(10).fill(120),
    ];
    const r = computeBbands(prices);
    expect(r.middle).toBe(100); // (80×10 + 120×10)/20
    expect(r.percentB).toBeGreaterThan(0.5);
    expect(r.upper).toBeGreaterThan(r.middle);
    expect(r.lower).toBeLessThan(r.middle);
  });

  it("커스텀 period=10, k=1", () => {
    const prices = Array(15).fill(100);
    const r = computeBbands(prices, 10, 1);
    expect(r.upper).toBe(100);
    expect(r.lower).toBe(100);
  });

  it("k=2 vs k=3 — k 클수록 밴드 넓음", () => {
    const prices = [
      ...Array(10).fill(80),
      ...Array(10).fill(120),
    ];
    const r2 = computeBbands(prices, 20, 2);
    const r3 = computeBbands(prices, 20, 3);
    expect(r3.upper - r3.lower).toBeGreaterThan(r2.upper - r2.lower);
  });

  it("insufficient → throws", () => {
    expect(() => computeBbands(Array(10).fill(100))).toThrow(/insufficient/);
  });

  it("k ≤ 0 → throws", () => {
    expect(() => computeBbands(Array(20).fill(100), 20, 0)).toThrow(/positive/);
  });

  it("period < 2 → throws", () => {
    expect(() => computeBbands(Array(20).fill(100), 1)).toThrow(/integer ≥2/);
  });
});
