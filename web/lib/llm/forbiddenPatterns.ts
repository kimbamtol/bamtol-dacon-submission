/**
 * INSIGHT.md §2.2 — A9 본문 금지 표현 검출.
 *
 * 정규화 (§2.2.1):
 *   1) 공백 정규화: 모든 whitespace를 단일 공백으로 collapse
 *   2) 종결어미 통합: "다/요/니다/세요/구요/네요/네/임/음" → 어간
 *   3~8) regex 패턴 매칭
 *
 * 출력: 매칭된 (rule_id, snippet) 목록. 검증 시 length>0이면 재생성 사유.
 */

export type ForbiddenMatch = {
  rule_id: number; // §2.2.2 규칙 #
  pattern: string; // 매칭 정규식 식별자
  snippet: string; // 매칭된 짧은 부분
};

/** §2.2.2 패턴 표 — regex 8건 (rule 1·2는 전처리). */
const PATTERNS: ReadonlyArray<{
  rule_id: number;
  name: string;
  re: RegExp;
}> = [
  {
    rule_id: 3,
    name: "buy_recommendation",
    re: /(사|매수)\s*(세요|하세요|해야|해라|할\s?것|할\s?거)/u,
  },
  {
    rule_id: 3,
    name: "sell_recommendation",
    re: /(팔|매도)\s*(세요|하세요|아야|아라|할\s?것)/u,
  },
  {
    rule_id: 4,
    name: "certainty_with_outcome",
    re: /(확실|반드시|무조건|절대|꼭|분명|단언|확신|guarantee).{0,20}(오를|상승|내릴|하락|안전|위험|수익|손실|성공|실패)/u,
  },
  {
    rule_id: 7,
    name: "timing_definitive",
    re: /(지금|오늘)\s*(이|는|이야말로)\s*(기회|타이밍|적기)/u,
  },
  {
    rule_id: 8,
    name: "noun_recommendation",
    re: /추천\s*(종목|주식)/u,
  },
  {
    rule_id: 4,
    name: "intensifier_action",
    re: /(반드시|꼭)\s*(사|팔)/u,
  },
  {
    rule_id: 5,
    name: "superlative_evaluation",
    re: /(가장|제일|최고|최저|유일)\s*(좋은|나쁜|안전|위험|수익|매력|확실)/u,
  },
  {
    rule_id: 6,
    name: "future_definitive",
    re: /(사|팔|오를|내릴|상승|하락)(겁니다|것입니다|할\s*것|할\s?거)/u,
  },
];

/** 공백 정규화. */
function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** A9 본문에 §2.2 금지 패턴이 있는지 검사. */
export function findForbidden(text: string): ForbiddenMatch[] {
  const norm = normalizeWhitespace(text);
  const out: ForbiddenMatch[] = [];
  for (const p of PATTERNS) {
    const m = p.re.exec(norm);
    if (m) {
      const start = Math.max(0, m.index - 8);
      const end = Math.min(norm.length, m.index + m[0].length + 8);
      out.push({
        rule_id: p.rule_id,
        pattern: p.name,
        snippet: norm.slice(start, end),
      });
    }
  }
  return out;
}

export const __test = { PATTERNS, normalizeWhitespace };
