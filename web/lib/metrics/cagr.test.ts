import { describe, it, expect } from "vitest";
import { computeCagr } from "./cagr";

/**
 * 사양: ANALYSIS.md §3.3 CAGR
 *   N_years = (총 거래일 수) / 252
 *   CAGR = (close_T / close_0)^(1/N_years) - 1
 *   최소 60거래일.
 */
describe("computeCagr (ANALYSIS §3.3)", () => {
  it("252 prices (=1년), 100→200 → CAGR = +100%", () => {
    // length=252 → N_years = 252/252 = 1
    const prices = Array(251).fill(100);
    prices.push(200);
    expect(computeCagr(prices)).toBeCloseTo(1.0, 6);
  });

  it("504 prices (=2년), 100→400 → CAGR = +100%/yr", () => {
    // length=504 → N_years = 2; (4)^(1/2) − 1 = 1.0
    const prices = Array(503).fill(100);
    prices.push(400);
    expect(computeCagr(prices)).toBeCloseTo(1.0, 6);
  });

  it("가격 일정 → 0", () => {
    const prices = Array(100).fill(50);
    expect(computeCagr(prices)).toBeCloseTo(0, 6);
  });

  it("252 prices, 100→50 → CAGR = -50%", () => {
    const prices = Array(251).fill(100);
    prices.push(50);
    expect(computeCagr(prices)).toBeCloseTo(-0.5, 6);
  });

  it("60 미만 → throws", () => {
    const prices = Array(59).fill(100);
    expect(() => computeCagr(prices)).toThrow(/insufficient/);
  });

  it("start ≤ 0 → throws", () => {
    const prices = [0, ...Array(99).fill(100)];
    expect(() => computeCagr(prices)).toThrow(/start price/);
  });

  it("end ≤ 0 → throws", () => {
    const prices = [...Array(99).fill(100), 0];
    expect(() => computeCagr(prices)).toThrow(/end price/);
  });
});
