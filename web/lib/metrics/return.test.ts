import { describe, it, expect } from "vitest";
import { computeReturn } from "./return";

/**
 * 사양: ANALYSIS.md §3.3 RETURN(period)
 *   RETURN_period = close_t / close_{t-N} - 1
 *   N: 1W=5, 1M=22, 3M=66, 1Y=252
 *
 * 검증: §13 V4 RETURN 합리성 (1Y |x|>3 reject 등)
 */
describe("computeReturn (ANALYSIS §3.3)", () => {
  describe("기본 산식", () => {
    it("1W: close_t / close_{t-5} - 1", () => {
      // 6 prices: index 0..5, t=5, t-N=0 (N=5)
      const prices = [100, 101, 102, 103, 104, 105];
      expect(computeReturn(prices, "1W")).toBeCloseTo(0.05, 6);
    });

    it("1M: close_t / close_{t-22} - 1", () => {
      // 23 prices, last/first = 1.10
      const prices = Array.from({ length: 23 }, (_, i) =>
        i === 0 ? 100 : i === 22 ? 110 : 100 + i * 0.4,
      );
      expect(computeReturn(prices, "1M")).toBeCloseTo(0.1, 6);
    });

    it("음수 수익률", () => {
      const prices = [100, 99, 98, 97, 96, 95];
      expect(computeReturn(prices, "1W")).toBeCloseTo(-0.05, 6);
    });

    it("0 수익률 (close_t == close_{t-N})", () => {
      const prices = [100, 110, 105, 95, 90, 100];
      expect(computeReturn(prices, "1W")).toBe(0);
    });
  });

  describe("period 매핑", () => {
    it.each([
      ["1W", 5],
      ["1M", 22],
      ["3M", 66],
      ["1Y", 252],
    ] as const)("%s → N=%d 거래일", (period, n) => {
      const prices = Array.from({ length: n + 1 }, (_, i) =>
        i === 0 ? 100 : i === n ? 200 : 100 + i,
      );
      expect(computeReturn(prices, period)).toBeCloseTo(1.0, 6);
    });
  });

  describe("결측·데이터 부족 (§10)", () => {
    it("거래일 부족 → throws", () => {
      const prices = [100, 101, 102]; // 1W는 6개 필요
      expect(() => computeReturn(prices, "1W")).toThrow(/insufficient/i);
    });

    it("빈 배열 → throws", () => {
      expect(() => computeReturn([], "1W")).toThrow(/insufficient/i);
    });

    it("기준점 가격 0 → throws (0으로 나눔 방지)", () => {
      const prices = [0, 1, 2, 3, 4, 5];
      expect(() => computeReturn(prices, "1W")).toThrow(/invalid base price/i);
    });
  });

  describe("V4 합리성 (§13)", () => {
    it("1W 절대값 > 1.0 (2배 임계) → reject", () => {
      // close_t / close_0 - 1 > 1.0 (즉 200% 상승)
      const prices = [100, 100, 100, 100, 100, 250]; // +150%
      expect(() => computeReturn(prices, "1W")).toThrow(/v4|implausible/i);
    });

    it("1M 절대값 > 2.0 → reject", () => {
      const prices = Array(23).fill(100);
      prices[22] = 350; // +250%
      expect(() => computeReturn(prices, "1M")).toThrow(/v4|implausible/i);
    });

    it("warning 임계 통과 (warn 안 던짐, 값은 반환)", () => {
      // 1W |x| > 0.5 warn 임계, 1.0 reject 임계 — 0.6은 warn만
      const prices = [100, 100, 100, 100, 100, 160]; // +60%
      expect(computeReturn(prices, "1W")).toBeCloseTo(0.6, 6);
    });
  });

  describe("입력 검증", () => {
    it("잘못된 period → throws", () => {
      const prices = [100, 101, 102, 103, 104, 105];
      // @ts-expect-error — 잘못된 period 런타임 검증
      expect(() => computeReturn(prices, "2W")).toThrow(/invalid period/i);
    });
  });
});
