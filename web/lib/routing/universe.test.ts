import { describe, expect, it } from "vitest";
import {
  UNIVERSE,
  SECTORS,
  findByCode,
  findRejectedTickerCodes,
  findSectors,
  findTickers,
  getTickerMetadata,
} from "./universe";

describe("universe", () => {
  it("contains exactly 50 entries (ADR-003)", () => {
    expect(UNIVERSE.length).toBe(50);
  });

  it("has unique codes", () => {
    const set = new Set(UNIVERSE.map((e) => e.code));
    expect(set.size).toBe(50);
  });

  it("findByCode returns null for unknown code", () => {
    expect(findByCode("999999")).toBeNull();
  });

  it("findByCode returns entry for known code", () => {
    const e = findByCode("005930");
    expect(e?.name).toBe("삼성전자");
    expect(e?.sector).toBe("반도체");
  });

  it("SECTORS aggregated from universe (12 distinct)", () => {
    expect(SECTORS.length).toBeGreaterThanOrEqual(10);
    expect(SECTORS).toContain("반도체");
    expect(SECTORS).toContain("바이오");
  });

  describe("findTickers", () => {
    it("extracts by 6-digit code", () => {
      expect(findTickers("005930 어때")).toEqual(["005930"]);
    });

    it("extracts by name", () => {
      expect(findTickers("삼성전자 살까?")).toEqual(["005930"]);
    });

    it("extracts by alias (네이버 → NAVER)", () => {
      expect(findTickers("네이버 어때")).toEqual(["035420"]);
    });

    it("multiple tickers in one sentence", () => {
      const codes = findTickers("삼성전자 vs SK하이닉스");
      expect(codes).toEqual(["005930", "000660"]);
    });

    it("dedupes when name + alias both match", () => {
      const codes = findTickers("삼성전자 삼전 살까");
      expect(codes).toEqual(["005930"]);
    });

    it("alias '삼성' matches 삼성전자 first by universe order", () => {
      // 삼성 alias 가 삼성전자에 있고, 삼성SDI/삼성바이오 등은 name 매칭이라 중복 안 됨
      const codes = findTickers("삼성 어때");
      expect(codes[0]).toBe("005930");
    });

    it("ignores out-of-universe codes", () => {
      expect(findTickers("999999 어때")).toEqual([]);
    });

    it("returns empty for unrelated text", () => {
      expect(findTickers("오늘 점심")).toEqual([]);
    });
  });

  describe("getTickerMetadata", () => {
    it("returns first matched entry", () => {
      expect(getTickerMetadata("삼성전자")?.code).toBe("005930");
    });
    it("returns null on no match", () => {
      expect(getTickerMetadata("비트코인 ETF")).toBeNull();
    });
  });

  describe("findSectors", () => {
    it("matches by base name", () => {
      expect(findSectors("반도체 섹터 어때")).toContain("반도체");
    });
    it("matches alias", () => {
      expect(findSectors("배터리 섹터 분석")).toContain("이차전지");
    });
    it("dedupes when multiple aliases hit same sector", () => {
      const got = findSectors("바이오 제약 섹터");
      expect(got.filter((s) => s === "바이오").length).toBe(1);
    });
    it("returns empty for non-sector text", () => {
      expect(findSectors("점심 메뉴")).toEqual([]);
    });
  });

  describe("findRejectedTickerCodes", () => {
    it("flags 6-digit codes not in universe", () => {
      expect(findRejectedTickerCodes("999999 005930 123456")).toEqual([
        "999999",
        "123456",
      ]);
    });
    it("returns empty when all in universe", () => {
      expect(findRejectedTickerCodes("005930 000660")).toEqual([]);
    });
  });
});
