import { describe, it, expect } from "vitest";
import { getSectorHeatmap } from "./sectorHeatmap";

describe("getSectorHeatmap (ANALYSIS §8.2)", () => {
  it("섹터별 그룹화 + 평균 + ticker_count", () => {
    const r = getSectorHeatmap({
      period: "1W",
      data: [
        {
          ticker: "005930",
          name: "삼성전자",
          sector_id: "SEMI",
          sector_name: "반도체",
          return_pct: 0.014,
        },
        {
          ticker: "000660",
          name: "SK하이닉스",
          sector_id: "SEMI",
          sector_name: "반도체",
          return_pct: 0.028,
        },
        {
          ticker: "105560",
          name: "KB금융",
          sector_id: "FIN",
          sector_name: "금융",
          return_pct: -0.018,
        },
      ],
    });
    expect(r.sectors).toHaveLength(2);
    const semi = r.sectors.find((s) => s.sector_id === "SEMI");
    expect(semi?.ticker_count).toBe(2);
    expect(semi?.return_pct).toBeCloseTo(0.021, 6);
  });

  it("정렬 — 섹터 평균 수익률 내림차순", () => {
    const r = getSectorHeatmap({
      period: "1W",
      data: [
        { ticker: "A", name: "A", sector_id: "FIN", sector_name: "금융", return_pct: -0.05 },
        { ticker: "B", name: "B", sector_id: "SEMI", sector_name: "반도체", return_pct: 0.10 },
        { ticker: "C", name: "C", sector_id: "BIO", sector_name: "바이오", return_pct: 0.02 },
      ],
    });
    expect(r.sectors[0].sector_id).toBe("SEMI");
    expect(r.sectors[1].sector_id).toBe("BIO");
    expect(r.sectors[2].sector_id).toBe("FIN");
  });

  it("컴포넌트 정렬 — 종목 수익률 내림차순", () => {
    const r = getSectorHeatmap({
      period: "1W",
      data: [
        { ticker: "A", name: "A", sector_id: "SEMI", sector_name: "반도체", return_pct: 0.01 },
        { ticker: "B", name: "B", sector_id: "SEMI", sector_name: "반도체", return_pct: 0.05 },
        { ticker: "C", name: "C", sector_id: "SEMI", sector_name: "반도체", return_pct: 0.03 },
      ],
    });
    const comps = r.sectors[0].components;
    expect(comps[0].ticker).toBe("B");
    expect(comps[1].ticker).toBe("C");
    expect(comps[2].ticker).toBe("A");
  });

  it("빈 입력 → 빈 sectors", () => {
    const r = getSectorHeatmap({ period: "1W", data: [] });
    expect(r.sectors).toEqual([]);
  });
});
