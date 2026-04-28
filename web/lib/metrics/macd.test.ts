import { describe, it, expect } from "vitest";
import { computeMacd } from "./macd";

/**
 * 사양: ANALYSIS.md §3.1 MACD(12, 26, 9) — 커스텀 가능
 *   MACD = EMA_fast − EMA_slow
 *   Signal = EMA(MACD, signal)
 *   Histogram = MACD − Signal
 */
describe("computeMacd (ANALYSIS §3.1)", () => {
  it("상수 가격 → MACD = Signal = Histogram = 0", () => {
    const prices = Array(40).fill(100);
    const r = computeMacd(prices);
    expect(r.macd).toBeCloseTo(0, 6);
    expect(r.signal).toBeCloseTo(0, 6);
    expect(r.histogram).toBeCloseTo(0, 6);
  });

  it("단조 상승 → MACD > 0 (EMA_fast가 EMA_slow 위)", () => {
    const prices = Array.from({ length: 60 }, (_, i) => 100 + i);
    const r = computeMacd(prices);
    expect(r.macd).toBeGreaterThan(0);
  });

  it("단조 하락 → MACD < 0", () => {
    const prices = Array.from({ length: 60 }, (_, i) => 200 - i);
    const r = computeMacd(prices);
    expect(r.macd).toBeLessThan(0);
  });

  it("커스텀 (5, 10, 4) — 최소 13 prices", () => {
    const prices = Array.from({ length: 30 }, (_, i) => 100 + i);
    const r = computeMacd(prices, 5, 10, 4);
    expect(r.macd).toBeGreaterThan(0);
  });

  it("fast ≥ slow → throws", () => {
    expect(() => computeMacd(Array(40).fill(100), 26, 12, 9)).toThrow(
      /fast.+must be < slow/,
    );
  });

  it("insufficient → throws", () => {
    expect(() => computeMacd(Array(20).fill(100))).toThrow(/insufficient/);
  });

  it("Histogram = MACD − Signal (정의)", () => {
    const prices = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i / 5));
    const r = computeMacd(prices);
    expect(r.histogram).toBeCloseTo(r.macd - r.signal, 6);
  });
});
