import { describe, expect, it } from "vitest";
import { findForbidden } from "./forbiddenPatterns";

describe("findForbidden — INSIGHT §2.2 금지표현", () => {
  it("rule 3: '사세요' 매수 권유", () => {
    const m = findForbidden("지금 사세요.");
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].rule_id).toBe(3);
  });

  it("rule 3: '매수하세요' 변형", () => {
    const m = findForbidden("매수하세요.");
    expect(m.length).toBeGreaterThan(0);
  });

  it("rule 3: '팔아라' 매도 권유", () => {
    const m = findForbidden("지금 팔아라");
    expect(m.length).toBeGreaterThan(0);
  });

  it("rule 4: '확실히 오를' 단정 미래", () => {
    const m = findForbidden("이 종목은 확실히 오를 것이라 봅니다.");
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].rule_id).toBe(4);
  });

  it("rule 7: '지금이 기회' 타이밍 단정", () => {
    const m = findForbidden("지금이 기회입니다.");
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].rule_id).toBe(7);
  });

  it("rule 8: '추천 종목'", () => {
    const m = findForbidden("오늘의 추천 종목은 ...");
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].rule_id).toBe(8);
  });

  it("rule 5: '가장 안전한' 단정 부사", () => {
    const m = findForbidden("이는 가장 안전한 선택입니다.");
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].rule_id).toBe(5);
  });

  it("권장 표현은 매칭되지 않음", () => {
    const text =
      "변동성이 28%로 universe 평균을 상회한다 [A3]. 모멘텀이 약한 신호가 관찰됩니다 [A2].";
    expect(findForbidden(text)).toHaveLength(0);
  });

  it("'상승 가능성이 있습니다' 같은 약한 표현은 매칭 X", () => {
    expect(
      findForbidden("최근 추세는 양의 모멘텀으로 상승 가능성이 있습니다 [A1]."),
    ).toHaveLength(0);
  });

  it("snippet에 매칭 부분이 포함됨", () => {
    const m = findForbidden("이 종목은 반드시 사야 합니다.");
    expect(m[0].snippet).toMatch(/반드시\s*사/);
  });
});
