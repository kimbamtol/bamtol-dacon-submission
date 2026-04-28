import { describe, it, expect } from "vitest";
import { getCorrelation } from "./correlation";

describe("getCorrelation (ANALYSIS §8.3)", () => {
  function genReturns(n: number, fn: (i: number) => number): number[] {
    return Array.from({ length: n }, (_, i) => fn(i));
  }

  it("동일 시리즈 → 모든 ρ = 1, 대각선 정규화된 1", () => {
    const series = genReturns(30, (i) => i * 0.001);
    const r = getCorrelation({
      period: "3M",
      series: { A: series, B: series, C: series },
    });
    expect(r.tickers).toEqual(["A", "B", "C"]);
    expect(r.matrix[0][0]).toBe(1);
    expect(r.matrix[1][1]).toBe(1);
    expect(r.matrix[2][2]).toBe(1);
    expect(r.matrix[0][1]).toBeCloseTo(1, 6);
    expect(r.matrix[0][2]).toBeCloseTo(1, 6);
    expect(r.warnings).toEqual([]);
  });

  it("zero-variance 시리즈 → 행/열 NaN + warnings에 ticker", () => {
    const moving = genReturns(30, (i) => i * 0.001);
    const flat = genReturns(30, () => 0); // 분산 0
    const r = getCorrelation({
      period: "3M",
      series: { A: moving, B: flat, C: moving },
    });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].ticker).toBe("B");
    expect(r.warnings[0].reason).toBe("zero_variance");
    // B의 행/열 모두 NaN
    expect(Number.isNaN(r.matrix[1][1])).toBe(true);
    expect(Number.isNaN(r.matrix[0][1])).toBe(true);
    expect(Number.isNaN(r.matrix[1][2])).toBe(true);
    // A·C 끼리는 정상 (둘 다 동일 시리즈 → ρ ≈ 1)
    expect(r.matrix[0][2]).toBeCloseTo(1, 6);
  });

  it("역방향 시리즈 → ρ = -1", () => {
    const a = genReturns(30, (i) => i * 0.001);
    const b = genReturns(30, (i) => -i * 0.001);
    const r = getCorrelation({ period: "3M", series: { A: a, B: b } });
    expect(r.matrix[0][1]).toBeCloseTo(-1, 6);
  });

  it("V5 대각선 정확히 1 (3종목)", () => {
    const a = genReturns(30, (i) => Math.sin(i));
    const b = genReturns(30, (i) => Math.cos(i));
    const c = genReturns(30, (i) => Math.sin(i * 2));
    const r = getCorrelation({ period: "3M", series: { A: a, B: b, C: c } });
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(r.matrix[i][i] - 1)).toBeLessThan(1e-6);
    }
  });

  it("결과는 대칭", () => {
    const a = genReturns(30, (i) => Math.sin(i / 5));
    const b = genReturns(30, (i) => Math.cos(i / 5));
    const r = getCorrelation({ period: "3M", series: { A: a, B: b } });
    expect(r.matrix[0][1]).toBeCloseTo(r.matrix[1][0], 10);
  });

  it("시리즈 < 30 → throws", () => {
    const short = genReturns(20, () => 0.01);
    expect(() =>
      getCorrelation({ period: "3M", series: { A: short, B: short } }),
    ).toThrow(/insufficient/);
  });

  it("길이 불일치 → throws", () => {
    expect(() =>
      getCorrelation({
        period: "3M",
        series: {
          A: genReturns(30, () => 0.01),
          B: genReturns(40, () => 0.01),
        },
      }),
    ).toThrow(/mismatch/);
  });

  it("ticker 1개 → throws", () => {
    expect(() =>
      getCorrelation({
        period: "3M",
        series: { A: genReturns(30, () => 0.01) },
      }),
    ).toThrow(/≥2/);
  });
});
