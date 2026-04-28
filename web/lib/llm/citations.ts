/**
 * INSIGHT.md §4 — 인용 마크업 검증.
 *
 * 검출: `[A1]` `[W3]` `[A2][A3]` 등 대괄호 위젯 ID 인용
 * 검증:
 *   - C2: citation ⊆ widget_plan ∩ {A1~A8, W0~W6}
 *   - A9 자기 인용 0회
 *   - 도구 ID(c1, c2 등) 인용 0회
 *   - 잘못된 형식([A1, A3] 쉼표 / [A1·A3]) 검출
 */

import type { WidgetId, WidgetPlanItem } from "../routing/types";

const VALID_IDS: ReadonlySet<string> = new Set([
  "W0",
  "W1",
  "W2",
  "W3",
  "W4",
  "W5",
  "W6",
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
  "A6",
  "A7",
  "A8",
  // A9는 자기 인용 금지 — VALID_IDS에 의도적으로 미포함
]);

const CITATION_TOKEN = /\[([A-Z][0-9]+(?:\s*[,·-]\s*[A-Z]?[0-9]+)?)\]/gu;
const SINGLE_ID = /^([A-Z][0-9]+)$/u;

export type CitationIssue =
  | { kind: "self_reference"; id: "A9" }
  | { kind: "invalid_format"; raw: string }
  | { kind: "tool_id"; id: string }
  | { kind: "not_in_plan"; id: string }
  | { kind: "unknown_id"; id: string };

export type CitationResult = {
  citations: WidgetId[]; // 본문에서 정상 추출된 인용
  issues: CitationIssue[];
  count_assertions: number; // 본문 단언 문장 수 (인용 부착률 계산용)
  count_cited_assertions: number;
};

const SENTENCE_SPLIT = /[.!?。!?]\s+|\n+/u;

function isSentenceAssertion(s: string): boolean {
  // 빈 / 공백만 / 메타블록 제외
  const trimmed = s.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith(">")) return false; // 면책 인용블록
  if (trimmed.startsWith("#")) return false; // 헤더
  return true;
}

/**
 * 본문에서 인용 추출 + 검증.
 *
 * widget_plan에 A9를 포함해 전달해도 무방 — VALID_IDS에서 A9를 제외해 자기 인용은
 * 항상 self_reference로 보고된다.
 */
export function extractCitations(
  body: string,
  widget_plan: readonly WidgetPlanItem[],
): CitationResult {
  const planSet = new Set(widget_plan.map((w) => w.widget_id));
  const issues: CitationIssue[] = [];
  const citations: WidgetId[] = [];

  let m: RegExpExecArray | null;
  CITATION_TOKEN.lastIndex = 0;
  while ((m = CITATION_TOKEN.exec(body)) !== null) {
    const inner = m[1];
    // 잘못된 구분자 (쉼표·중점·하이픈) 검출
    if (/[,·-]/.test(inner)) {
      issues.push({ kind: "invalid_format", raw: m[0] });
      continue;
    }
    const sm = SINGLE_ID.exec(inner);
    if (!sm) {
      issues.push({ kind: "invalid_format", raw: m[0] });
      continue;
    }
    const id = sm[1];
    if (id === "A9") {
      issues.push({ kind: "self_reference", id: "A9" });
      continue;
    }
    // 도구 ID는 c1·c2 등 소문자 — 대문자 strict regex라 실제로는 매칭 안 됨.
    // 하지만 [c1] 같은 케이스 별도 처리 필요. (소문자 인용 검출)
    if (!VALID_IDS.has(id)) {
      issues.push({ kind: "unknown_id", id });
      continue;
    }
    if (!planSet.has(id as WidgetId)) {
      issues.push({ kind: "not_in_plan", id });
      continue;
    }
    citations.push(id as WidgetId);
  }

  // 도구 ID 인용 검출 (소문자 c+숫자)
  const toolRefs = body.match(/\[c[0-9]+\]/g);
  if (toolRefs) {
    for (const r of toolRefs) {
      const id = r.slice(1, -1);
      issues.push({ kind: "tool_id", id });
    }
  }

  // 본문 단언 인용 부착률 계산
  let countAssert = 0;
  let countCited = 0;
  for (const sent of body.split(SENTENCE_SPLIT)) {
    if (!isSentenceAssertion(sent)) continue;
    countAssert++;
    if (CITATION_TOKEN.test(sent)) countCited++;
    CITATION_TOKEN.lastIndex = 0; // 다음 문장 재사용 위해 리셋
  }

  return {
    citations: dedupe(citations),
    issues,
    count_assertions: countAssert,
    count_cited_assertions: countCited,
  };
}

function dedupe(ids: WidgetId[]): WidgetId[] {
  return Array.from(new Set(ids));
}

export const __test = { VALID_IDS, CITATION_TOKEN };
