/**
 * /watchlist — localStorage 기반 동적 워치리스트 (R3-14).
 *
 * 서버에서 50종목 1D 2봉(`fetchAllDailyQuotes`) prefetch → 클라이언트 컴포넌트가
 * localStorage 코드 목록을 필터해 가격·등락 표시. 빈 상태에는 안내.
 */

import { fetchAllDailyQuotes } from "@/lib/data/db";
import { UNIVERSE } from "@/lib/routing/universe";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { WatchlistClient, type Quote } from "./client";

export const dynamic = "force-dynamic";

async function buildQuoteMap(): Promise<{ quotes: Record<string, Quote>; source: "db" | "fixture"; date: string | null }> {
  try {
    const map = await fetchAllDailyQuotes();
    if (map.size > 0) {
      const quotes: Record<string, Quote> = {};
      let latest: Date | null = null;
      for (const [code, q] of map) {
        const change = q.last.close - q.prev.close;
        const changePct = q.prev.close ? (change / q.prev.close) * 100 : 0;
        quotes[code] = {
          price: q.last.close,
          change,
          changePct,
        };
        if (!latest || q.last.timestamp > latest) latest = q.last.timestamp;
      }
      return { quotes, source: "db", date: latest ? latest.toISOString().slice(0, 10) : null };
    }
  } catch {
    // fall through
  }
  // fixture 폴백
  const quotes: Record<string, Quote> = {};
  for (const e of UNIVERSE) {
    const bars = getOhlcvSlice(e.code, "1Y") ?? [];
    const last = bars[bars.length - 1];
    const prev = bars[bars.length - 2];
    if (!last || !prev) continue;
    const change = last.close - prev.close;
    const changePct = prev.close ? (change / prev.close) * 100 : 0;
    quotes[e.code] = { price: last.close, change, changePct };
  }
  const lastBar = getOhlcvSlice(UNIVERSE[0].code, "1Y")?.slice(-1)[0];
  return { quotes, source: "fixture", date: lastBar?.date ?? null };
}

export default async function WatchlistPage() {
  const { quotes, source, date } = await buildQuoteMap();
  return <WatchlistClient quotes={quotes} source={source} date={date} />;
}
