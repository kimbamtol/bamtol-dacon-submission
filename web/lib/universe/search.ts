/**
 * Universe 자동완성 검색 (Phase 1, ADR-006 §0.3 / 개선사항.md §4 [1]).
 *
 * 점수 매핑:
 *   - 6자리 코드 prefix : 100
 *   - 종목명 prefix     : 90
 *   - 별칭 prefix       : 80
 *   - 종목명 substring  : 60
 *   - 별칭 substring    : 50
 *   - 6자리 코드 부분포함: 40 (예: "005"가 "005930"·"005380" 모두 매칭)
 *
 * 정렬: 점수 내림차순 → universe 정의 순서 (시총 큰 순 비슷).
 * 동일 코드 중복 제거.
 */

import { UNIVERSE, type StockEntry } from "@/lib/routing/universe";

export type SearchHit = {
  entry: StockEntry;
  score: number;
  matched: "code-prefix" | "name-prefix" | "alias-prefix"
         | "name-substr" | "alias-substr" | "code-substr";
};

const MAX_RESULTS_DEFAULT = 8;

export function searchStocks(
  query: string,
  limit: number = MAX_RESULTS_DEFAULT,
): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const hits: SearchHit[] = [];
  const seen = new Set<string>();

  for (const entry of UNIVERSE) {
    if (seen.has(entry.code)) continue;
    const code = entry.code;
    const name = entry.name.toLowerCase();
    const aliases = entry.aliases.map((a) => a.toLowerCase());

    let best: { score: number; matched: SearchHit["matched"] } | null = null;
    const tryHit = (score: number, matched: SearchHit["matched"]) => {
      if (best === null || score > best.score) best = { score, matched };
    };

    if (code.startsWith(q)) tryHit(100, "code-prefix");
    else if (code.includes(q)) tryHit(40, "code-substr");

    if (name.startsWith(q)) tryHit(90, "name-prefix");
    else if (name.includes(q)) tryHit(60, "name-substr");

    for (const a of aliases) {
      if (!a) continue;
      if (a.startsWith(q)) tryHit(80, "alias-prefix");
      else if (a.includes(q)) tryHit(50, "alias-substr");
    }

    if (best !== null) {
      hits.push({ entry, score: (best as { score: number }).score, matched: (best as { matched: SearchHit["matched"] }).matched });
      seen.add(code);
    }
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return UNIVERSE.indexOf(a.entry) - UNIVERSE.indexOf(b.entry);
  });

  return hits.slice(0, limit);
}
