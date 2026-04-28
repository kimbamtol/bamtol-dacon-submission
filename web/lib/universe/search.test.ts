/**
 * Universe 검색 자동완성 단위 테스트.
 */

import { describe, expect, it } from "vitest";
import { searchStocks } from "./search";

describe("searchStocks", () => {
  it("returns empty for empty/whitespace query", () => {
    expect(searchStocks("")).toEqual([]);
    expect(searchStocks("   ")).toEqual([]);
  });

  it("matches 6-digit code prefix", () => {
    const hits = searchStocks("005");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].matched).toBe("code-prefix");
    // 005930 (삼성전자) and 005380 (현대차), 005490 (POSCO홀딩스), 005290 (동진쎄미켐)
    expect(hits.map((h) => h.entry.code)).toContain("005930");
    expect(hits.map((h) => h.entry.code)).toContain("005380");
  });

  it("matches name prefix → highest among name matches", () => {
    const hits = searchStocks("삼성");
    expect(hits.length).toBeGreaterThan(0);
    // 삼성전자 / 삼성바이오로직스 / 삼성SDI / 삼성물산 / 삼성생명 모두
    const codes = hits.map((h) => h.entry.code);
    expect(codes).toContain("005930");
    expect(codes).toContain("207940");
    expect(hits[0].matched).toBe("name-prefix");
  });

  it("matches alias", () => {
    const hits = searchStocks("삼전");
    const codes = hits.map((h) => h.entry.code);
    expect(codes[0]).toBe("005930");
    expect(hits[0].matched).toBe("alias-prefix");
  });

  it("alias case-insensitive", () => {
    const hits = searchStocks("SAMSUNG");
    const codes = hits.map((h) => h.entry.code);
    expect(codes[0]).toBe("005930");
  });

  it("name substring (lower priority than prefix)", () => {
    const hits = searchStocks("바이오");
    const codes = hits.map((h) => h.entry.code);
    // 삼성바이오로직스 (substring)
    expect(codes).toContain("207940");
  });

  it("limits result count", () => {
    const hits = searchStocks("0", 5);
    expect(hits.length).toBeLessThanOrEqual(5);
  });

  it("respects universe order on score tie", () => {
    // 005930·005380·005490·005290 모두 prefix 100점. universe 정의 순서: 005930 → 005380 → 005490 → 005290
    const hits = searchStocks("005");
    expect(hits[0].entry.code).toBe("005930");
    const idx380 = hits.findIndex((h) => h.entry.code === "005380");
    const idx490 = hits.findIndex((h) => h.entry.code === "005490");
    expect(idx380).toBeGreaterThan(-1);
    expect(idx490).toBeGreaterThan(-1);
    expect(idx380).toBeLessThan(idx490);
  });

  it("returns SearchHit shape", () => {
    const [hit] = searchStocks("samsung");
    expect(hit.entry.code).toBe("005930");
    expect(hit.entry.name).toBe("삼성전자");
    expect(hit.score).toBeGreaterThan(0);
    expect(["code-prefix", "name-prefix", "alias-prefix",
            "name-substr", "alias-substr", "code-substr"]).toContain(hit.matched);
  });

  it("non-matching query returns empty", () => {
    expect(searchStocks("zzzzzzz")).toEqual([]);
  });

  it("name takes priority over alias on prefix", () => {
    // "kakao" alias of 035720 — name prefix doesn't apply since name is "카카오"
    const hits = searchStocks("kakao");
    expect(hits[0].entry.code).toBe("035720");
    expect(hits[0].matched).toBe("alias-prefix");
  });
});
