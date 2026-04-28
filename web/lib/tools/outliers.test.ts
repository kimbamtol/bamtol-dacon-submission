import { describe, it, expect } from "vitest";
import { findOutliers, type DataPoint } from "./outliers";

function mkData(
  values: number[],
  sectorId = "SEMI",
  sectorName = "반도체",
): DataPoint[] {
  return values.map((v, i) => ({
    ticker: `T${String(i).padStart(3, "0")}`,
    sector_id: sectorId,
    sector_name: sectorName,
    value: v,
  }));
}

describe("findOutliers (ANALYSIS §8.4)", () => {
  describe("zscore", () => {
    it("정상 분포에서 큰 값 1개 → 이상치", () => {
      // 평균 0, stdev ~0.01, 0.05는 5σ → 이상치
      const data = mkData([
        ...Array(20).fill(0),
        0.001,
        -0.001,
        0.002,
        -0.002,
        0.05, // outlier
      ]);
      const r = findOutliers({ data, scope: "universe", method: "zscore" });
      expect(r.groups[0].outliers).toHaveLength(1);
      expect(r.groups[0].outliers[0].value).toBe(0.05);
      expect(Math.abs(r.groups[0].outliers[0].score)).toBeGreaterThanOrEqual(2);
    });

    it("기본 threshold = 2.0", () => {
      const data = mkData([1, 1, 1, 1, 1, 1, 1, 1, 1, 5]);
      const r = findOutliers({ data, scope: "universe", method: "zscore" });
      expect(r.threshold).toBe(2.0);
    });

    it("커스텀 threshold = 3.0 → 더 엄격", () => {
      const data = mkData([1, 1, 1, 1, 1, 1, 1, 1, 1, 5]);
      const r = findOutliers({
        data,
        scope: "universe",
        method: "zscore",
        threshold: 3.0,
      });
      expect(r.groups[0].outliers).toHaveLength(0);
    });
  });

  describe("mad", () => {
    it("MAD는 stdev 영향 없는 큰 값에 강건", () => {
      const data = mkData([1, 2, 3, 4, 5, 6, 7, 8, 9, 100]);
      const r = findOutliers({ data, scope: "universe", method: "mad" });
      expect(r.threshold).toBe(2.5);
      expect(r.groups[0].outliers.length).toBeGreaterThan(0);
      expect(r.groups[0].outliers.find((o) => o.value === 100)).toBeDefined();
    });
  });

  describe("iqr (Tukey)", () => {
    it("기본 multiplier k=1.5", () => {
      const data = mkData([1, 2, 3, 4, 5, 6, 7, 8, 9, 50]);
      const r = findOutliers({ data, scope: "universe", method: "iqr" });
      expect(r.threshold).toBe(1.5);
      expect(r.groups[0].outliers.find((o) => o.value === 50)).toBeDefined();
    });
  });

  describe("scope=sector", () => {
    it("섹터별 그룹 분리", () => {
      const data: DataPoint[] = [
        ...mkData([1, 1, 1, 1, 1, 1, 1, 1, 1, 9], "SEMI", "반도체"),
        ...mkData([2, 2, 2, 2, 2, 2, 2, 2, 2, 20], "FIN", "금융"),
      ];
      const r = findOutliers({ data, scope: "sector", method: "zscore" });
      expect(r.groups).toHaveLength(2);
      const semi = r.groups.find((g) => g.sector_id === "SEMI");
      expect(semi?.outliers.find((o) => o.value === 9)).toBeDefined();
    });

    it("sector_id 지정 시 단일 섹터만", () => {
      const data: DataPoint[] = [
        ...mkData([1, 1, 1, 1, 1, 1, 1, 1, 1, 9], "SEMI", "반도체"),
        ...mkData([2, 2, 2, 2, 2, 2, 2, 2, 2, 20], "FIN", "금융"),
      ];
      const r = findOutliers({
        data,
        scope: "sector",
        method: "zscore",
        sector_id: "FIN",
      });
      expect(r.groups).toHaveLength(1);
      expect(r.groups[0].sector_id).toBe("FIN");
    });
  });

  describe("안전값", () => {
    it("n < 5 → outliers=[] + insufficient_sample", () => {
      const data = mkData([1, 2, 3, 4]);
      const r = findOutliers({ data, scope: "universe", method: "zscore" });
      expect(r.groups[0].outliers).toEqual([]);
      expect(r.groups[0].warning).toBe("insufficient_sample");
    });

    it("stdev=0 → outliers=[] + zero_dispersion (zscore)", () => {
      const data = mkData([5, 5, 5, 5, 5, 5]);
      const r = findOutliers({ data, scope: "universe", method: "zscore" });
      expect(r.groups[0].outliers).toEqual([]);
      expect(r.groups[0].warning).toBe("zero_dispersion");
    });

    it("MAD=0 → zero_dispersion (mad)", () => {
      // 다수가 동일값 → MAD=0
      const data = mkData([5, 5, 5, 5, 5, 5, 5, 8]);
      const r = findOutliers({ data, scope: "universe", method: "mad" });
      expect(r.groups[0].warning).toBe("zero_dispersion");
    });

    it("IQR=0 → zero_dispersion (iqr)", () => {
      const data = mkData([5, 5, 5, 5, 5, 5, 5, 8]);
      const r = findOutliers({ data, scope: "universe", method: "iqr" });
      expect(r.groups[0].warning).toBe("zero_dispersion");
    });
  });
});
