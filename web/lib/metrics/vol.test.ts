import { describe, it, expect } from "vitest";
import { computeVol } from "./vol";

/**
 * 사양: ANALYSIS.md §3.2 VOL(period)
 *   VOL_30D = stdev(daily_return over 30) × 100   (일간 %)
 *   VOL_ANN = stdev(daily_return over period) × sqrt(252) × 100   (연환산 %)
 *   허용 period: 30D / 3M / 1Y / ALL
 *
 * 검증: §13 V7 VOL_ANN ≥ 0 및 < 5.0 (500%) — 초과 시 reject.
 */

/** 교대로 ×1.01, ×0.99를 적용한 가격 시리즈 — 정확히 ±0.01 returns 생성. */
function alternatingPrices(n: number, start = 100): number[] {
  const prices = [start];
  for (let i = 0; i < n; i++) {
    prices.push(prices[i] * (i % 2 === 0 ? 1.01 : 0.99));
  }
  return prices;
}

describe("computeVol (ANALYSIS §3.2)", () => {
  describe("기본 산식", () => {
    it("상수 가격 → VOL = 0", () => {
      const prices = Array(31).fill(100);
      expect(computeVol(prices, "30D")).toBe(0);
    });

    it("VOL_30D — 30 alternating ±1% returns: stdev × 100", () => {
      // 30 returns alternating ±0.01: 평균=0, sample_var = sum(0.01²)/(n-1) = 0.003/29
      // stdev = sqrt(0.003/29) ≈ 0.010172, × 100 = 1.0172
      const prices = alternatingPrices(30);
      expect(computeVol(prices, "30D")).toBeCloseTo(1.0172, 3);
    });

    it("VOL_3M (annualized) = stdev × sqrt(252) × 100", () => {
      // 66 alternating returns: stdev = sqrt(0.0066/65) ≈ 0.010077
      // × sqrt(252) × 100 ≈ 15.99
      const prices = alternatingPrices(66);
      expect(computeVol(prices, "3M")).toBeCloseTo(15.99, 1);
    });
  });

  describe("period 매핑", () => {
    it.each(["30D", "3M", "1Y", "ALL"] as const)("%s 허용", (p) => {
      const prices = alternatingPrices(252);
      expect(() => computeVol(prices, p)).not.toThrow();
    });

    it("잘못된 period → throws", () => {
      const prices = alternatingPrices(40);
      // @ts-expect-error invalid period coverage
      expect(() => computeVol(prices, "1W")).toThrow(/invalid period/);
    });
  });

  describe("결측·데이터 부족 (§3.2 50% 또는 ≥30 returns)", () => {
    it("30D에 returns 29개 → throws", () => {
      const prices = alternatingPrices(29);
      expect(() => computeVol(prices, "30D")).toThrow(/insufficient/);
    });

    it("ALL에 returns < 30 → throws", () => {
      const prices = alternatingPrices(20);
      expect(() => computeVol(prices, "ALL")).toThrow(/insufficient/);
    });

    it("3M에 50% (33 returns) 통과", () => {
      const prices = alternatingPrices(33);
      expect(() => computeVol(prices, "3M")).not.toThrow();
    });
  });

  describe("V7 합리성 (§13)", () => {
    it("VOL_ANN ≥ 500% → reject", () => {
      // 극단적 시리즈로 VOL > 500% 유도
      const prices: number[] = [100];
      for (let i = 0; i < 252; i++) {
        prices.push(prices[i] * (i % 2 === 0 ? 2.5 : 0.4));
      }
      expect(() => computeVol(prices, "1Y")).toThrow(/V7|implausible/);
    });
  });
});
