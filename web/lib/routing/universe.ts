/**
 * Universe — 50종목 마스터 + 메타데이터 매칭.
 *
 * 종목 코드/이름/시장 출처: StockNote `apps/engine/app/data/universe.py` (KOSPI 30 + KOSDAQ 20).
 * 섹터 분류: 본 프로젝트에서 추가 (KRX 표준 산업분류 단순화) — ROUTING I3·I4·I6 sector compare 입력.
 *
 * ANALYSIS.md §0 / ADR-003: universe = 정확히 50종목. 신규 추가 시 본 파일과 sector 매핑 동시 갱신.
 */

export type Market = "KOSPI" | "KOSDAQ";

export type Sector =
  | "반도체"
  | "이차전지"
  | "바이오"
  | "자동차"
  | "인터넷"
  | "금융"
  | "에너지·화학"
  | "철강·조선·기계"
  | "통신·유틸리티"
  | "소비재"
  | "엔터·게임"
  | "디스플레이·가전";

export type StockEntry = {
  code: string;
  name: string;
  market: Market;
  sector: Sector;
  /** 자연어 매칭용 별칭 — 사용자가 흔히 쓰는 약어/별명. */
  aliases: readonly string[];
};

export const UNIVERSE: readonly StockEntry[] = [
  // ── KOSPI 30 ────────────────────────────────────────────
  { code: "005930", name: "삼성전자", market: "KOSPI", sector: "반도체", aliases: ["삼전", "samsung", "삼성"] },
  { code: "000660", name: "SK하이닉스", market: "KOSPI", sector: "반도체", aliases: ["하이닉스", "sk하닉"] },
  { code: "373220", name: "LG에너지솔루션", market: "KOSPI", sector: "이차전지", aliases: ["lg엔솔", "엘지엔솔", "엔솔"] },
  { code: "207940", name: "삼성바이오로직스", market: "KOSPI", sector: "바이오", aliases: ["삼바", "삼성바이오"] },
  { code: "005380", name: "현대차", market: "KOSPI", sector: "자동차", aliases: ["현대자동차"] },
  { code: "000270", name: "기아", market: "KOSPI", sector: "자동차", aliases: ["기아차"] },
  { code: "068270", name: "셀트리온", market: "KOSPI", sector: "바이오", aliases: [] },
  { code: "035420", name: "NAVER", market: "KOSPI", sector: "인터넷", aliases: ["네이버", "naver"] },
  { code: "035720", name: "카카오", market: "KOSPI", sector: "인터넷", aliases: ["kakao"] },
  { code: "005490", name: "POSCO홀딩스", market: "KOSPI", sector: "철강·조선·기계", aliases: ["포스코", "포스코홀딩스", "posco"] },
  { code: "006400", name: "삼성SDI", market: "KOSPI", sector: "이차전지", aliases: ["sdi"] },
  { code: "051910", name: "LG화학", market: "KOSPI", sector: "에너지·화학", aliases: ["엘지화학"] },
  { code: "105560", name: "KB금융", market: "KOSPI", sector: "금융", aliases: ["국민은행", "kb"] },
  { code: "055550", name: "신한지주", market: "KOSPI", sector: "금융", aliases: ["신한금융", "신한"] },
  { code: "086790", name: "하나금융지주", market: "KOSPI", sector: "금융", aliases: ["하나금융", "하나"] },
  { code: "316140", name: "우리금융지주", market: "KOSPI", sector: "금융", aliases: ["우리금융", "우리"] },
  { code: "138040", name: "메리츠금융지주", market: "KOSPI", sector: "금융", aliases: ["메리츠"] },
  { code: "028260", name: "삼성물산", market: "KOSPI", sector: "소비재", aliases: [] },
  { code: "096770", name: "SK이노베이션", market: "KOSPI", sector: "에너지·화학", aliases: ["sk이노"] },
  { code: "011200", name: "HMM", market: "KOSPI", sector: "철강·조선·기계", aliases: ["에이치엠엠"] },
  { code: "329180", name: "HD현대중공업", market: "KOSPI", sector: "철강·조선·기계", aliases: ["현대중공업", "hd현중"] },
  { code: "012450", name: "한화에어로스페이스", market: "KOSPI", sector: "철강·조선·기계", aliases: ["한화에어로", "한화"] },
  { code: "033780", name: "KT&G", market: "KOSPI", sector: "소비재", aliases: ["케이티앤지", "ktng"] },
  { code: "032830", name: "삼성생명", market: "KOSPI", sector: "금융", aliases: [] },
  { code: "034020", name: "두산에너빌리티", market: "KOSPI", sector: "에너지·화학", aliases: ["두산"] },
  { code: "066570", name: "LG전자", market: "KOSPI", sector: "디스플레이·가전", aliases: ["엘지전자"] },
  { code: "015760", name: "한국전력", market: "KOSPI", sector: "통신·유틸리티", aliases: ["한전"] },
  { code: "017670", name: "SK텔레콤", market: "KOSPI", sector: "통신·유틸리티", aliases: ["skt", "에스케이텔레콤"] },
  { code: "259960", name: "크래프톤", market: "KOSPI", sector: "엔터·게임", aliases: ["배그", "krafton"] },
  { code: "042700", name: "한미반도체", market: "KOSPI", sector: "반도체", aliases: ["한미반도", "한미"] },
  // ── KOSDAQ 20 ───────────────────────────────────────────
  { code: "196170", name: "알테오젠", market: "KOSDAQ", sector: "바이오", aliases: [] },
  { code: "247540", name: "에코프로비엠", market: "KOSDAQ", sector: "이차전지", aliases: ["에코비엠"] },
  { code: "086520", name: "에코프로", market: "KOSDAQ", sector: "이차전지", aliases: [] },
  { code: "028300", name: "HLB", market: "KOSDAQ", sector: "바이오", aliases: ["에이치엘비"] },
  { code: "058470", name: "리노공업", market: "KOSDAQ", sector: "반도체", aliases: ["리노"] },
  { code: "214150", name: "클래시스", market: "KOSDAQ", sector: "바이오", aliases: [] },
  { code: "087010", name: "펩트론", market: "KOSDAQ", sector: "바이오", aliases: [] },
  { code: "068760", name: "셀트리온제약", market: "KOSDAQ", sector: "바이오", aliases: ["셀트제약"] },
  { code: "145020", name: "휴젤", market: "KOSDAQ", sector: "바이오", aliases: [] },
  { code: "036830", name: "솔브레인", market: "KOSDAQ", sector: "반도체", aliases: [] },
  { code: "240810", name: "원익IPS", market: "KOSDAQ", sector: "반도체", aliases: ["원익"] },
  { code: "005290", name: "동진쎄미켐", market: "KOSDAQ", sector: "반도체", aliases: ["동진"] },
  { code: "214370", name: "케어젠", market: "KOSDAQ", sector: "바이오", aliases: [] },
  { code: "204270", name: "제이앤티씨", market: "KOSDAQ", sector: "디스플레이·가전", aliases: ["jntc"] },
  { code: "263750", name: "펄어비스", market: "KOSDAQ", sector: "엔터·게임", aliases: ["검은사막"] },
  { code: "293490", name: "카카오게임즈", market: "KOSDAQ", sector: "엔터·게임", aliases: ["카게임"] },
  { code: "035900", name: "JYP Ent.", market: "KOSDAQ", sector: "엔터·게임", aliases: ["jyp", "제이와이피"] },
  { code: "041510", name: "에스엠", market: "KOSDAQ", sector: "엔터·게임", aliases: ["sm", "sm엔터"] },
  { code: "122870", name: "와이지엔터테인먼트", market: "KOSDAQ", sector: "엔터·게임", aliases: ["yg", "와이지"] },
  { code: "112040", name: "위메이드", market: "KOSDAQ", sector: "엔터·게임", aliases: ["미르"] },
] as const;

if (UNIVERSE.length !== 50) {
  throw new Error(`UNIVERSE must contain exactly 50 entries, got ${UNIVERSE.length}`);
}

const BY_CODE = new Map<string, StockEntry>(UNIVERSE.map((e) => [e.code, e]));

/** ROUTING §4 키워드 사전에 등장하는 섹터명. universe 내 sector 명과 일치. */
export const SECTORS: readonly Sector[] = Array.from(
  new Set(UNIVERSE.map((e) => e.sector)),
) as Sector[];

/** "반도체 섹터", "금융 섹터" 등 자연어 표현 → Sector 매핑 별칭. */
const SECTOR_ALIASES: Record<string, Sector> = {
  반도체: "반도체",
  이차전지: "이차전지",
  배터리: "이차전지",
  바이오: "바이오",
  제약: "바이오",
  자동차: "자동차",
  완성차: "자동차",
  인터넷: "인터넷",
  플랫폼: "인터넷",
  금융: "금융",
  은행: "금융",
  보험: "금융",
  에너지: "에너지·화학",
  화학: "에너지·화학",
  철강: "철강·조선·기계",
  조선: "철강·조선·기계",
  기계: "철강·조선·기계",
  중공업: "철강·조선·기계",
  통신: "통신·유틸리티",
  유틸리티: "통신·유틸리티",
  소비재: "소비재",
  엔터: "엔터·게임",
  엔터테인먼트: "엔터·게임",
  게임: "엔터·게임",
  디스플레이: "디스플레이·가전",
  가전: "디스플레이·가전",
};

export function findByCode(code: string): StockEntry | null {
  return BY_CODE.get(code) ?? null;
}

/**
 * 자연어 토큰에서 universe 종목 추출.
 *
 * 매칭 우선순위:
 *   1. 6자리 종목 코드 정확 일치
 *   2. name 정확 포함 (대소문자 무시)
 *   3. alias 정확 포함 (대소문자 무시)
 *
 * 동일 ticker 중복 제거. 매칭 순서는 universe 정의 순서.
 *
 * 한국어는 공백 분리가 일관되지 않아 substring 매칭이 핵심. 다만 너무 짧은 alias
 * (예: "삼성")는 다른 종목명과 충돌하는데, 우선순위가 universe 순서이므로
 * "삼성전자"가 먼저 매칭되어 자연 처리됨.
 */
export function findTickers(text: string): string[] {
  const lower = text.toLowerCase();
  const result: string[] = [];
  const seen = new Set<string>();

  // 1) 6자리 코드 직접
  const codeRe = /\b\d{6}\b/g;
  for (const m of lower.matchAll(codeRe)) {
    const code = m[0];
    if (BY_CODE.has(code) && !seen.has(code)) {
      seen.add(code);
      result.push(code);
    }
  }

  // 2) 종목명 포함
  for (const e of UNIVERSE) {
    if (seen.has(e.code)) continue;
    if (lower.includes(e.name.toLowerCase())) {
      seen.add(e.code);
      result.push(e.code);
    }
  }

  // 3) alias 포함
  for (const e of UNIVERSE) {
    if (seen.has(e.code)) continue;
    for (const a of e.aliases) {
      if (a.length === 0) continue;
      if (lower.includes(a.toLowerCase())) {
        seen.add(e.code);
        result.push(e.code);
        break;
      }
    }
  }

  return result;
}

/**
 * getTickerMetadata — ROUTING.md §6 도구 카탈로그.
 *
 * 자연어 1건 → 메타데이터 1건 (가장 첫 번째 매칭) 또는 null.
 */
export function getTickerMetadata(query: string): StockEntry | null {
  const codes = findTickers(query);
  if (codes.length === 0) return null;
  return findByCode(codes[0]);
}

/** 자연어에서 등장한 고유 섹터 추출 (I6 sector compare cardinality 산출용). */
export function findSectors(text: string): Sector[] {
  const lower = text.toLowerCase();
  const result: Sector[] = [];
  const seen = new Set<Sector>();
  for (const [alias, sector] of Object.entries(SECTOR_ALIASES)) {
    if (lower.includes(alias.toLowerCase()) && !seen.has(sector)) {
      seen.add(sector);
      result.push(sector);
    }
  }
  return result;
}

/** universe 외 ticker 코드 후보 — `len(ticker_str) === 6 && all digits` 인데 BY_CODE에 없는 경우. */
export function findRejectedTickerCodes(text: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const codeRe = /\b\d{6}\b/g;
  for (const m of text.matchAll(codeRe)) {
    const code = m[0];
    if (!BY_CODE.has(code) && !seen.has(code)) {
      seen.add(code);
      result.push(code);
    }
  }
  return result;
}
