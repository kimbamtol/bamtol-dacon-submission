import { describe, it, expect } from "vitest";
import { computeSharpe } from "./sharpe";

/**
 * 사양: ANALYSIS.md §3.2 SHARPE(period)
 *   SHARPE = (mean_d - r_f / 252) × sqrt(252) / std_d        (r_f는 연율)
 *          = mean_d × sqrt(252) / std_d                       (r_f = 0)
 *   허용 period: 3M / 1Y / ALL
 *
 * 검증: §13 V3 |x| > 5 warn / > 10 reject.
 */

function alternatingPrices(n: number, start = 100): number[] {
  const prices = [start];
  for (let i = 0; i < n; i++) {
    prices.push(prices[i] * (i % 2 === 0 ? 1.01 : 0.99));
  }
  return prices;
}

describe("computeSharpe (ANALYSIS §3.2)", () => {
  describe("기본 산식 (r_f=0)", () => {
    it("교대 ±1% returns (n=66) → mean=0 → SHARPE=0", () => {
      const prices = alternatingPrices(66);
      expect(computeSharpe(prices, "3M")).toBeCloseTo(0, 6);
    });

    it("ALL 60 returns에서 mean=0 → 0", () => {
      const prices = alternatingPrices(60);
      expect(computeSharpe(prices, "ALL")).toBeCloseTo(0, 6);
    });
  });

  describe("r_f 적용", () => {
    it("r_f 양수 → SHARPE 감소", () => {
      // 평균 양수 returns 만들기: 매번 1.001배
      const prices: number[] = [100];
      for (let i = 0; i < 66; i++) prices.push(prices[i] * 1.001);
      // 모든 returns = 0.001 → std = 0 → SHARPE = Infinity (reject 처리)
      // r_f 효과 검증을 위해 노이즈 추가
      const noisy: number[] = [100];
      for (let i = 0; i < 66; i++) {
        const factor = i % 3 === 0 ? 1.005 : i % 3 === 1 ? 0.998 : 1.001;
        noisy.push(noisy[i] * factor);
      }
      const s0 = computeSharpe(noisy, "3M", 0);
      const s1 = computeSharpe(noisy, "3M", 0.03); // 연율 3%
      expect(s1).toBeLessThan(s0);
    });

    it("r_f 기본값은 0", () => {
      const prices: number[] = [100];
      for (let i = 0; i < 66; i++) {
        const factor = i % 3 === 0 ? 1.005 : i % 3 === 1 ? 0.998 : 1.001;
        prices.push(prices[i] * factor);
      }
      expect(computeSharpe(prices, "3M")).toBe(computeSharpe(prices, "3M", 0));
    });
  });

  describe("period 매핑", () => {
    it.each(["3M", "1Y", "ALL"] as const)("%s 허용", (p) => {
      const prices = alternatingPrices(252);
      expect(() => computeSharpe(prices, p)).not.toThrow();
    });

    it("VOL의 30D는 SHARPE에서 거부", () => {
      const prices = alternatingPrices(66);
      // @ts-expect-error invalid period coverage
      expect(() => computeSharpe(prices, "30D")).toThrow(/invalid period/);
    });
  });

  describe("결측·데이터 부족", () => {
    it("3M에 returns < 66 → throws", () => {
      const prices = alternatingPrices(50);
      expect(() => computeSharpe(prices, "3M")).toThrow(/insufficient/);
    });

    it("ALL에 returns < 60 → throws", () => {
      const prices = alternatingPrices(50);
      expect(() => computeSharpe(prices, "ALL")).toThrow(/insufficient/);
    });
  });

  describe("std=0 → 정의 불가", () => {
    it("상수 가격(returns=0) → throws", () => {
      // 모든 returns = 0 → std = 0 → SHARPE 정의 불가
      const prices = Array(67).fill(100);
      expect(() => computeSharpe(prices, "3M")).toThrow(/zero stdev|undefined/i);
    });
  });

  describe("V3 합리성 (§13)", () => {
    it("|SHARPE| > 10 → reject", () => {
      // 매우 안정적인 양의 트렌드: 작은 노이즈 + 큰 평균
      const prices: number[] = [100];
      for (let i = 0; i < 66; i++) {
        const noise = i % 2 === 0 ? 1.0001 : 0.99995; // 매우 작은 노이즈
        prices.push(prices[i] * 1.01 * noise);
      }
      expect(() => computeSharpe(prices, "3M")).toThrow(/V3|implausible/);
    });
  });
});
