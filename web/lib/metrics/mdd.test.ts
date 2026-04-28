import { describe, it, expect } from "vitest";
import { computeMdd } from "./mdd";

/**
 * 사양: ANALYSIS.md §3.2 MDD(period) Maximum Drawdown
 *   rolling_max_t = max(close_0..close_t) (period 윈도우 내)
 *   drawdown_t    = (close_t − rolling_max_t) / rolling_max_t
 *   MDD           = min(drawdown_t)        (음수)
 *   허용 period: 3M / 1Y / ALL
 *
 * 검증: §13 V2 MDD ≤ 0 — 양수 → reject.
 */

describe("computeMdd (ANALYSIS §3.2)", () => {
  describe("기본 산식", () => {
    it("[100, 95, 105, 90, 110, 88] 1Y 윈도우 → MDD = -0.20", () => {
      // rolling_max: [100,100,105,105,110,110]
      // drawdowns:   [0,-0.05,0,-0.143,0,-0.20]
      // MDD = -0.20
      const prices = [100, 95, 105, 90, 110, 88, ...Array(247).fill(88)];
      expect(computeMdd(prices, "1Y")).toBeCloseTo(-0.2, 6);
    });

    it("단조 증가 → MDD = 0", () => {
      const prices = Array.from({ length: 100 }, (_, i) => 100 + i);
      expect(computeMdd(prices, "ALL")).toBe(0);
    });

    it("단조 감소 → MDD = (last - first) / first", () => {
      // 100 → 50, MDD = -0.50
      const prices = Array.from({ length: 100 }, (_, i) => 100 - i * 0.5);
      expect(computeMdd(prices, "ALL")).toBeCloseTo(-0.495, 3);
    });

    it("같은 값 반복 → MDD = 0", () => {
      const prices = Array(100).fill(100);
      expect(computeMdd(prices, "ALL")).toBe(0);
    });
  });

  describe("period 윈도우", () => {
    it.each(["3M", "1Y", "ALL"] as const)("%s 허용", (p) => {
      const prices = Array.from({ length: 252 }, (_, i) => 100 + i);
      expect(() => computeMdd(prices, p)).not.toThrow();
    });

    it("3M은 마지막 66일만 사용 — 그 이전의 큰 dd 무시", () => {
      // 처음 100일: 100→50으로 큰 dd
      // 마지막 66일: 50→55 단조 증가
      const prices = [
        ...Array.from({ length: 100 }, (_, i) => 100 - i * 0.5),
        ...Array.from({ length: 66 }, (_, i) => 50 + i * 0.075),
      ];
      // 3M 윈도우는 마지막 66일만 — 단조 증가이므로 MDD = 0
      expect(computeMdd(prices, "3M")).toBe(0);
    });

    it("잘못된 period → throws", () => {
      const prices = Array(100).fill(100);
      // @ts-expect-error invalid period coverage
      expect(() => computeMdd(prices, "30D")).toThrow(/invalid period/);
    });
  });

  describe("결측 — period의 50%", () => {
    it("3M 33일 미만 → throws", () => {
      const prices = Array(20).fill(100);
      expect(() => computeMdd(prices, "3M")).toThrow(/insufficient/);
    });

    it("3M 33일 통과", () => {
      const prices = Array(33).fill(100);
      expect(() => computeMdd(prices, "3M")).not.toThrow();
    });
  });

  describe("V2 합리성 (§13)", () => {
    it("MDD ≤ 0 — 양수 발생 X (구조적 보장)", () => {
      // 어떤 가격 시리즈여도 drawdown은 ≤0
      const prices = [100, 200, 150, 300, 250];
      expect(computeMdd(prices, "ALL")).toBeLessThanOrEqual(0);
    });

    it("중간 0 가격 → drawdown −100%", () => {
      // rolling_max는 100 유지, dd_t = (0-100)/100 = -1
      const prices = [100, 0, 50, 60, 70, ...Array(60).fill(70)];
      expect(computeMdd(prices, "ALL")).toBeCloseTo(-1, 6);
    });

    it("첫 가격 0 → throws (rolling_max가 0)", () => {
      const prices = [0, 0, ...Array(64).fill(0)];
      expect(() => computeMdd(prices, "ALL")).toThrow(/zero/);
    });
  });
});
