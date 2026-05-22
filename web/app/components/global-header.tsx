/**
 * GlobalHeader — 모든 페이지 상단 공통 헤더 (ADR-006 R3-03).
 *
 * - StockSearch 자동완성: 어디서든 종목 검색 가능.
 * - "선정 50종목" + 데이터 기준일(KIS Open API 1D 가장 최근 거래일) 표시.
 * - server component. DB 실패 시 "—" 표시 (페이지 렌더는 계속).
 *
 * DB 매 요청 호출 회피 — 모듈 레벨 in-memory cache (TTL 60초, Codex 1R Item 6).
 * 데이콘 스냅샷 데이터는 분 단위로 변하지 않음. 새 ETL 적재 시 최대 60초 stale.
 */

import { StockSearch } from "@/app/components/stock-search";
import { getPool } from "@/lib/data/db";

export const dynamic = "force-dynamic";

const TTL_MS = 60_000;
let cachedDate: string | null = null;
let cachedAt = 0;
let inflight: Promise<string | null> | null = null;

async function fetchLatestDate(): Promise<string | null> {
  try {
    const res = await getPool().query<{ ts: Date | null }>(
      "SELECT MAX(timestamp) AS ts FROM stock_prices WHERE interval = '1D'",
    );
    const ts = res.rows[0]?.ts ?? null;
    if (!ts) return null;
    return ts.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

async function loadLatestDate(): Promise<string | null> {
  const now = Date.now();
  if (cachedDate !== null && now - cachedAt < TTL_MS) return cachedDate;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const v = await fetchLatestDate();
      cachedDate = v;
      cachedAt = Date.now();
      return v;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function GlobalHeader() {
  const date = await loadLatestDate();
  return (
    <header className="app-header">
      <StockSearch />
      <div className="header-meta">
        <span className="pill">한국 50 · 미국 50 · 코인 4</span>
        <span>{date ?? "—"} · KRW/USD</span>
      </div>
    </header>
  );
}
