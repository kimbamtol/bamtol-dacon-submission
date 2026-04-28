import { describe, it, expect } from "vitest";
import { getSectorAggregate } from "./sectorAggregate";

describe("getSectorAggregate (ANALYSIS §7)", () => {
  it("동일 가중 평균 — 단일 섹터 3종목", () => {
    const r = getSectorAggregate({
      metric: "RETURN",
      period: "3M",
      data: [
        { ticker: "A", sector_id: "SEMI", sector_name: "반도체", value: 0.10 },
        { ticker: "B", sector_id: "SEMI", sector_name: "반도체", value: 0.20 },
        { ticker: "C", sector_id: "SEMI", sector_name: "반도체", value: 0.30 },
      ],
    });
    expect(r.sectors).toHaveLength(1);
    expect(r.sectors[0].value).toBeCloseTo(0.2, 6);
    expect(r.sectors[0].n_members).toBe(3);
  });

  it("여러 섹터 분리", () => {
    const r = getSectorAggregate({
      metric: "RETURN",
      data: [
        { ticker: "A", sector_id: "SEMI", sector_name: "반도체", value: 0.10 },
        { ticker: "B", sector_id: "FIN", sector_name: "금융", value: -0.05 },
        { ticker: "C", sector_id: "FIN", sector_name: "금융", value: -0.10 },
      ],
    });
    expect(r.sectors).toHaveLength(2);
    const semi = r.sectors.find((s) => s.sector_id === "SEMI");
    const fin = r.sectors.find((s) => s.sector_id === "FIN");
    expect(semi?.value).toBeCloseTo(0.1, 6);
    expect(fin?.value).toBeCloseTo(-0.075, 6);
  });

  it("결측 일부 — 결측 제외하고 평균", () => {
    const r = getSectorAggregate({
      metric: "RETURN",
      data: [
        { ticker: "A", sector_id: "SEMI", sector_name: "반도체", value: 0.10 },
        { ticker: "B", sector_id: "SEMI", sector_name: "반도체", value: null },
        { ticker: "C", sector_id: "SEMI", sector_name: "반도체", value: 0.30 },
      ],
    });
    expect(r.sectors[0].value).toBeCloseTo(0.2, 6);
    expect(r.sectors[0].n_members).toBe(2);
    expect(r.sectors[0].n_total).toBe(3);
  });

  it("50% 이상 결측 → sectors 배열에서 제외 + warnings에 명시", () => {
    const r = getSectorAggregate({
      metric: "RETURN",
      data: [
        { ticker: "A", sector_id: "SEMI", sector_name: "반도체", value: null },
        { ticker: "B", sector_id: "SEMI", sector_name: "반도체", value: null },
        { ticker: "C", sector_id: "SEMI", sector_name: "반도체", value: 0.30 },
      ],
    });
    // SEMI는 sectors에서 빠짐
    expect(r.sectors.find((s) => s.sector_id === "SEMI")).toBeUndefined();
    // warnings에 명시
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0].sector_id).toBe("SEMI");
    expect(r.warnings[0].reason).toBe("majority_missing");
  });

  it("NaN도 결측으로 간주", () => {
    const r = getSectorAggregate({
      metric: "RETURN",
      data: [
        { ticker: "A", sector_id: "SEMI", sector_name: "반도체", value: 0.10 },
        { ticker: "B", sector_id: "SEMI", sector_name: "반도체", value: NaN },
        { ticker: "C", sector_id: "SEMI", sector_name: "반도체", value: 0.30 },
      ],
    });
    expect(r.sectors[0].n_members).toBe(2);
  });

  it("V6: sectors 안의 모든 행은 n_members > 0 (omitted는 warnings로)", () => {
    const r = getSectorAggregate({
      metric: "RETURN",
      data: [
        { ticker: "A", sector_id: "SEMI", sector_name: "반도체", value: 0.10 },
        { ticker: "B", sector_id: "FIN", sector_name: "금융", value: null },
      ],
    });
    for (const s of r.sectors) {
      expect(s.n_members).toBeGreaterThan(0);
    }
    // FIN은 warnings로
    expect(r.warnings.find((w) => w.sector_id === "FIN")).toBeDefined();
  });
});
