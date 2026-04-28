import { describe, it, expect } from "vitest";
import { computeMa, computeMa20, computeMa60 } from "./ma";

/**
 * 사양: ANALYSIS.md §3.1 MA20·MA60
 *   MA_n_t = mean(close_{t-n+1}..close_t)
 */
describe("computeMa (ANALYSIS §3.1)", () => {
  it("[1,2,3,4,5] period 3 → mean(3,4,5) = 4", () => {
    expect(computeMa([1, 2, 3, 4, 5], 3)).toBe(4);
  });

  it("상수 → 그대로", () => {
    expect(computeMa(Array(20).fill(100), 20)).toBe(100);
  });

  it("커스텀 period=7", () => {
    const prices = Array.from({ length: 10 }, (_, i) => i + 1);
    // mean(4..10) = 7
    expect(computeMa(prices, 7)).toBe(7);
  });

  it("MA20 helper — 20 prices 필요", () => {
    expect(computeMa20(Array(20).fill(50))).toBe(50);
  });

  it("MA60 helper — 60 prices 필요", () => {
    expect(computeMa60(Array(60).fill(75))).toBe(75);
  });

  it("insufficient → throws", () => {
    expect(() => computeMa([1, 2, 3], 5)).toThrow(/insufficient/);
  });

  it("period 0 → throws", () => {
    expect(() => computeMa([1, 2, 3], 0)).toThrow(/positive integer/);
  });

  it("period 비정수 → throws", () => {
    expect(() => computeMa([1, 2, 3], 2.5)).toThrow(/positive integer/);
  });
});
