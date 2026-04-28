import { describe, it, expect } from "vitest";
import { computeMomentum } from "./momentum";

/**
 * 사양: ANALYSIS.md §3.3 MOMENTUM_60D
 *   MOMENTUM_60D = close_t / close_{t-60} - 1
 */
describe("computeMomentum (ANALYSIS §3.3)", () => {
  it("기본 60일 — index 0=100, index 60=200 → +1.0", () => {
    const prices = Array(61).fill(100);
    prices[60] = 200;
    expect(computeMomentum(prices)).toBeCloseTo(1.0, 6);
  });

  it("음수 모멘텀", () => {
    const prices = Array(61).fill(100);
    prices[60] = 80;
    expect(computeMomentum(prices)).toBeCloseTo(-0.2, 6);
  });

  it("커스텀 days=30", () => {
    const prices = Array(31).fill(100);
    prices[30] = 110;
    expect(computeMomentum(prices, 30)).toBeCloseTo(0.1, 6);
  });

  it("커스텀 days=120", () => {
    const prices = Array(121).fill(100);
    prices[120] = 130;
    expect(computeMomentum(prices, 120)).toBeCloseTo(0.3, 6);
  });

  it("기본 60일에 60개 → throws (61 필요)", () => {
    const prices = Array(60).fill(100);
    expect(() => computeMomentum(prices)).toThrow(/insufficient/);
  });

  it("base price 0 → throws", () => {
    const prices = [0, ...Array(60).fill(100)];
    expect(() => computeMomentum(prices)).toThrow(/invalid base/);
  });

  it("days 비정수 → throws", () => {
    const prices = Array(100).fill(100);
    expect(() => computeMomentum(prices, 1.5)).toThrow(/positive integer/);
  });
});
