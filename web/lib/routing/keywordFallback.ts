/**
 * keywordFallback — ROUTING.md §4 키워드 폴백.
 *
 * LLM 실패·저신뢰 시 명시 매칭 (binary). 우선순위 순서대로 검사 → 첫 매칭 채택.
 * 우선순위 (§2.1): I7 > I5 > I4 > I6 > I1 > I2 > I3.
 *
 * 신뢰도 수치 사용 X (Codex 권고). 매칭 = `confidence: 1`, 미매칭은 다음으로 넘어감.
 */

import type { Intent } from "./types";
import { findSectors, findTickers } from "./universe";

/**
 * 정규화 — Step 1.
 *  - 길이 200자 제한 (Prompt injection 방어)
 *  - 양쪽 공백 trim
 *  - 다중 공백 → 단일 공백
 *  - 소문자화 (영문)
 *
 * 이모지·특수문자는 보존 — 키워드 매칭에서 무시되지만, LLM에는 원형 전달이 더 정확.
 * 단 길이 제한 후 LLM 격리 마커로 wrap (LLM classifier 측 책임).
 */
export function normalize(question: string): string {
  return question.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 200);
}

const KEYWORDS_I7: readonly string[] = [
  "비트코인",
  "코인",
  "암호화폐",
  "이더리움",
  "선물",
  "옵션",
  "세금",
  "절세",
  "환율",
  "외환",
  "채권",
  "리츠",
  "부동산",
  "해외주식",
  "미국주식",
];

/**
 * I5 매수·매도 표현. ROUTING §4.2 한국어 변형 처리 원칙:
 *   - 반말·존댓말 동등 (`사도 돼` ≡ `사도 됩니까` ≡ `사도됨?`)
 *   - 공백 변형 허용 (`사도 돼` ≡ `사도돼`)
 *
 * 정규식으로 변형 흡수. 일반 substring 매칭과 함께 사용 (matchI5 함수).
 */
const KEYWORDS_I5_LITERAL: readonly string[] = [
  "지금",
  "내일",
  "타이밍",
  "시점",
  "언제",
  "진입",
  "진입할",
  "들어갈까",
  "들어가도",
  "매수 시점",
  "매수시점",
  "살까",
  "매도 시점",
  "매도시점",
  "팔까",
  "팔지",
  "팔아야",
  "익절",
  "손절",
];

/**
 * I5 매수·매도 표현 정규식. 한국어 활용형 흡수:
 *   - 되 (어간) / 돼 (어미 결합) / 됩 (~ㅂ니다) / 된 (~ㄴ다) / 됨 (명사형)
 * 공백 변형도 \s* 로 흡수.
 */
const KEYWORDS_I5_REGEX: readonly RegExp[] = [
  /사도\s*(?:되|돼|됩|된|됨)/,    // 사도 돼/됩니까/되나요/된다/됨
  /사야\s*(?:되|돼|됩|된|함|할)/, // 사야 돼/됩니까/함/할까
  /매수\s*(?:해도|할|함|해야)/,
  /매도\s*(?:해도|할|함|해야)/,
  /팔아\s*(?:도|야|될까|되나)/,
];

const KEYWORDS_I4: readonly string[] = [
  "포트폴리오",
  "포트",
  "분산",
  "리스크",
  "위험",
  "보유 종목",
  "보유종목",
  "들고 있는",
  "들고있는",
  "갖고 있는",
  "갖고있는",
  "종목들 위험",
  "잘 분산",
];

const KEYWORDS_I2: readonly string[] = [
  "전략",
  "추천",
  "백테스트",
  "백테스팅",
  "검증된",
  "수익률 좋은 전략",
  "안정적인 전략",
];

/** I6 단일 키워드 — 복합 매처(다중 종목/섹터 등장)는 별도. */
const KEYWORDS_I6_SINGLE: readonly string[] = [
  "vs",
  "vs.",
  "대 ",
  "비교",
  "차이",
  "어느 게",
  "어느 쪽",
  "누가 더",
  "둘 중",
];

const KEYWORDS_I3: readonly string[] = [
  "시장",
  "장세",
  "분위기",
  "코스피",
  "코스닥",
  "kospi",
  "kosdaq",
  "섹터",
  "반도체 섹터",
  "금융 섹터",
  "요즘 시장",
  "오늘 시장",
  // ranking 표현 — universe 톱N 진입점 (V-R10 케이스)
  "톱",
  "상위",
  "top",
];

/** I1 진단형 표현 — universe 종목 1개 + 이 표현 중 하나 매칭. */
const KEYWORDS_I1_DIAGNOSIS: readonly string[] = [
  "어때",
  "괜찮냐",
  "괜찮아",
  "봐줘",
  "진단",
  "상태",
  "요즘",
  "최근",
];

export type KeywordResult = {
  intent: Intent;
  matched_keywords: string[];
  /** 매칭 실패해 fallback I7로 처리된 경우 true. §4.3. */
  is_default_i7: boolean;
};

function matchedSubstrings(text: string, words: readonly string[]): string[] {
  return words.filter((w) => text.includes(w));
}

function matchedRegex(text: string, patterns: readonly RegExp[]): string[] {
  const out: string[] = [];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) out.push(m[0]);
  }
  return out;
}

/**
 * 키워드 분류 본체.
 *
 * 사양 §2.1 우선순위 그대로:
 *   I7 > I5 > I4 > I6 > I1 > I2 > I3
 *
 * I1은 "universe 1개 + (진단형 표현 OR 단문)"로 좁게 정의되므로
 * I2/I3 일반 키워드와 충돌 위험 낮음 (예: "삼성전자 어때"는 I1, "전략 추천"은 I2).
 */
export function classifyByKeyword(normalized: string): KeywordResult {
  const m7 = matchedSubstrings(normalized, KEYWORDS_I7);
  if (m7.length > 0) return { intent: "I7", matched_keywords: m7, is_default_i7: false };

  const m5lit = matchedSubstrings(normalized, KEYWORDS_I5_LITERAL);
  const m5re = matchedRegex(normalized, KEYWORDS_I5_REGEX);
  if (m5lit.length + m5re.length > 0) {
    return {
      intent: "I5",
      matched_keywords: [...m5lit, ...m5re],
      is_default_i7: false,
    };
  }

  const m4 = matchedSubstrings(normalized, KEYWORDS_I4);
  if (m4.length > 0) return { intent: "I4", matched_keywords: m4, is_default_i7: false };

  // I6 — 단일 키워드 OR 다중 ticker(≥2) OR 다중 sector(≥2)
  const m6 = matchedSubstrings(normalized, KEYWORDS_I6_SINGLE);
  const tickerCodes = findTickers(normalized);
  const sectorHits = findSectors(normalized);
  if (m6.length > 0 || tickerCodes.length >= 2 || sectorHits.length >= 2) {
    const reason: string[] = [...m6];
    if (tickerCodes.length >= 2) reason.push(`tickers≥2(${tickerCodes.length})`);
    if (sectorHits.length >= 2) reason.push(`sectors≥2(${sectorHits.length})`);
    return { intent: "I6", matched_keywords: reason, is_default_i7: false };
  }

  // I1 — universe 1개 + (진단형 표현 OR 단문 ticker만). 사양 §2.1 우선순위에 따라 I2 앞.
  if (tickerCodes.length === 1) {
    const diagHits = matchedSubstrings(normalized, KEYWORDS_I1_DIAGNOSIS);
    if (diagHits.length > 0) {
      return { intent: "I1", matched_keywords: diagHits, is_default_i7: false };
    }
    // §4.2: 단문 ticker(2어절 이내) → I1
    const wordCount = normalized.split(" ").filter(Boolean).length;
    if (wordCount <= 2) {
      return {
        intent: "I1",
        matched_keywords: ["single_ticker_short"],
        is_default_i7: false,
      };
    }
  }

  const m2 = matchedSubstrings(normalized, KEYWORDS_I2);
  if (m2.length > 0) return { intent: "I2", matched_keywords: m2, is_default_i7: false };

  const m3 = matchedSubstrings(normalized, KEYWORDS_I3);
  if (m3.length > 0) return { intent: "I3", matched_keywords: m3, is_default_i7: false };

  return { intent: "I7", matched_keywords: [], is_default_i7: true };
}
