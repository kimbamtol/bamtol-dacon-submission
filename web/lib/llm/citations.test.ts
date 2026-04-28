import { describe, expect, it } from "vitest";
import { extractCitations } from "./citations";
import type { WidgetPlanItem } from "../routing/types";

const PLAN: WidgetPlanItem[] = [
  { widget_id: "A1" },
  { widget_id: "A2" },
  { widget_id: "A3" },
  { widget_id: "A9" },
];

describe("extractCitations", () => {
  it("extracts valid single citation", () => {
    const r = extractCitations("변동성 28% [A3]입니다.", PLAN);
    expect(r.citations).toEqual(["A3"]);
    expect(r.issues).toHaveLength(0);
  });

  it("extracts multiple adjacent [A1][A2]", () => {
    const r = extractCitations("두 신호 [A1][A2] 관찰.", PLAN);
    expect(new Set(r.citations)).toEqual(new Set(["A1", "A2"]));
  });

  it("dedupes repeated citations", () => {
    const r = extractCitations("[A1] 그리고 [A1].", PLAN);
    expect(r.citations).toEqual(["A1"]);
  });

  it("flags A9 self-reference", () => {
    const r = extractCitations("AI 해설 [A9]에 따르면", PLAN);
    expect(r.issues.some((i) => i.kind === "self_reference")).toBe(true);
    expect(r.citations).toHaveLength(0);
  });

  it("flags id not in plan", () => {
    const r = extractCitations("위젯 [A8]을 참조", PLAN);
    expect(r.issues.some((i) => i.kind === "not_in_plan")).toBe(true);
  });

  it("flags invalid format with comma [A1, A2]", () => {
    const r = extractCitations("[A1, A2]", PLAN);
    expect(r.issues.some((i) => i.kind === "invalid_format")).toBe(true);
  });

  it("flags invalid format with hyphen [A1-A3]", () => {
    const r = extractCitations("[A1-A3]", PLAN);
    expect(r.issues.some((i) => i.kind === "invalid_format")).toBe(true);
  });

  it("flags tool id [c1]", () => {
    const r = extractCitations("도구 [c1] 결과", PLAN);
    expect(r.issues.some((i) => i.kind === "tool_id")).toBe(true);
  });

  it("counts assertion citation rate (C1)", () => {
    const body =
      "RSI는 과매수입니다 [A2]. MACD는 데드크로스입니다 [A2]. 모멘텀이 둔화됩니다 [A1].";
    const r = extractCitations(body, PLAN);
    expect(r.count_assertions).toBe(3);
    expect(r.count_cited_assertions).toBe(3);
  });

  it("disclaimer block lines (>) are not counted as assertions", () => {
    const body = "본문 [A1].\n\n> ⚠ 면책.\n";
    const r = extractCitations(body, PLAN);
    expect(r.count_assertions).toBe(1);
  });
});
