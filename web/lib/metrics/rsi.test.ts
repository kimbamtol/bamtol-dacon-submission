import { describe, it, expect } from "vitest";
import { computeRsi } from "./rsi";

/**
 * 사양: ANALYSIS.md §3.1 RSI(14 기본, 커스텀 period 허용)
 *   Wilder smoothing.
 *   avg_loss = 0 이면 RSI = 100.
 */
describe("computeRsi (ANALYSIS §3.1)", () => {
  it("단조 증가 (모든 변화량 양수) → RSI = 100", () => {
    const prices = Array.from({ length: 20 }, (_, i) => 100 + i);
    expect(computeRsi(prices)).toBe(100);
  });

  it("단조 감소 → RSI = 0", () => {
    const prices = Array.from({ length: 20 }, (_, i) => 100 - i);
    expect(computeRsi(prices)).toBeCloseTo(0, 6);
  });

  it("상수 가격 → avg_gain=avg_loss=0 → RSI=100 (스펙 단서)", () => {
    const prices = Array(20).fill(100);
    expect(computeRsi(prices)).toBe(100);
  });

  it("교대로 +1, -1 (대칭) → RSI ≈ 50", () => {
    // 15 prices, gains/losses 모두 평균 동일
    const prices = [100];
    for (let i = 0; i < 14; i++) {
      prices.push(prices[i] + (i % 2 === 0 ? 1 : -1));
    }
    expect(computeRsi(prices)).toBeCloseTo(50, 0);
  });

  it("커스텀 period=7", () => {
    const prices = Array.from({ length: 20 }, (_, i) => 100 + i);
    expect(computeRsi(prices, 7)).toBe(100);
  });

  it("RSI ∈ [0, 100] V1 보장", () => {
    const prices = Array.from({ length: 30 }, (_, i) =>
      100 + (i % 3 === 0 ? -2 : 1),
    );
    const rsi = computeRsi(prices);
    expect(rsi).toBeGreaterThanOrEqual(0);
    expect(rsi).toBeLessThanOrEqual(100);
  });

  it("insufficient → throws", () => {
    expect(() => computeRsi([100, 101, 102])).toThrow(/insufficient/);
  });

  it("period 1 이하 → throws", () => {
    expect(() => computeRsi(Array(20).fill(100), 1)).toThrow(/integer ≥2/);
  });
});
