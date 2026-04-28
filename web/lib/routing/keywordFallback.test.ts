import { describe, expect, it } from "vitest";
import { classifyByKeyword, normalize } from "./keywordFallback";

describe("normalize", () => {
  it("trims and collapses whitespace", () => {
    expect(normalize("  hello   world  ")).toBe("hello world");
  });

  it("lowercases english", () => {
    expect(normalize("KOSPI vs KOSDAQ")).toBe("kospi vs kosdaq");
    expect(normalize("HELLO")).toBe("hello");
  });

  it("limits to 200 chars", () => {
    const long = "가".repeat(300);
    expect(normalize(long).length).toBe(200);
  });
});

describe("classifyByKeyword — priority I7 > I5 > I4 > I6 > I1 > I2 > I3", () => {
  it("I7 wins over everything (코인 + 살까 → I7)", () => {
    const r = classifyByKeyword(normalize("비트코인 살까"));
    expect(r.intent).toBe("I7");
  });

  it("I5 — 살까", () => {
    const r = classifyByKeyword(normalize("삼성전자 살까?"));
    expect(r.intent).toBe("I5");
  });

  it("I5 — 매수 시점", () => {
    expect(classifyByKeyword(normalize("매수 시점이 언제일까")).intent).toBe("I5");
  });

  it("I5 — 정중 변형 사도 됩니까", () => {
    expect(classifyByKeyword(normalize("삼성전자 사도 됩니까")).intent).toBe("I5");
  });

  it("I5 — 정중 변형 사도 되나요", () => {
    expect(classifyByKeyword(normalize("사도 되나요")).intent).toBe("I5");
  });

  it("I5 — 매수해도 (공백 변형)", () => {
    expect(classifyByKeyword(normalize("지금 매수해도 됩니까")).intent).toBe("I5");
  });

  it("I4 — 포트폴리오 위험해?", () => {
    expect(classifyByKeyword(normalize("포트폴리오 위험해?")).intent).toBe("I4");
  });

  it("I6 — vs 키워드", () => {
    expect(classifyByKeyword(normalize("삼성전자 vs SK하이닉스")).intent).toBe("I6");
  });

  it("I6 — 다중 ticker (vs 없이)", () => {
    expect(classifyByKeyword(normalize("삼성전자 SK하이닉스 셀트리온 어때")).intent).toBe("I6");
  });

  it("I6 — 다중 섹터", () => {
    expect(classifyByKeyword(normalize("반도체 바이오 어떤 섹터가 강해")).intent).toBe("I6");
  });

  it("I2 — 전략 추천", () => {
    expect(classifyByKeyword(normalize("변동성 낮은 전략 추천")).intent).toBe("I2");
  });

  it("I3 — 시장 분위기", () => {
    expect(classifyByKeyword(normalize("오늘 시장 어땠어?")).intent).toBe("I3");
  });

  it("I3 — 코스피", () => {
    expect(classifyByKeyword(normalize("코스피 흐름")).intent).toBe("I3");
  });

  it("I1 — 단일 종목 + 진단형", () => {
    expect(classifyByKeyword(normalize("삼성전자 어때")).intent).toBe("I1");
  });

  it("I1 — 단문 ticker만", () => {
    expect(classifyByKeyword(normalize("삼성전자")).intent).toBe("I1");
  });

  it("I7 default — 의미불명", () => {
    const r = classifyByKeyword(normalize("ㅁㄴㅇㄹ"));
    expect(r.intent).toBe("I7");
    expect(r.is_default_i7).toBe(true);
  });

  it("I7 default — 빈 질문", () => {
    expect(classifyByKeyword(normalize("")).is_default_i7).toBe(true);
  });

  it("matched_keywords reflects hit", () => {
    const r = classifyByKeyword(normalize("삼성전자 살까?"));
    expect(r.matched_keywords).toContain("살까");
  });
});
