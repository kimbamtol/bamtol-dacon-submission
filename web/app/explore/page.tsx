/**
 * /explore — 종목 탐색 (Phase 1, R3-08 DB 연동).
 *
 * 50종목 universe를 섹터별 그룹으로 그리드 표시. 카드 클릭 시 /stock/[code] 진입.
 *
 * 데이터:
 *   - 가격: 일봉 시세 (DB)(`fetchAllDailyQuotes`) — 실패 시 대체 산출 데이터 폴백.
 *   - 출처는 카드 그룹 메타에 표기.
 *
 * Phase 1.5+에서 정렬·필터(시총/등락/RSI 등) 추가 예정.
 */

import Link from "next/link";
import { UNIVERSE, SECTORS, type Sector } from "@/lib/routing/universe";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { fetchAllDailyQuotes } from "@/lib/data/db";
import { ExploreChatPanel } from "./chat-panel";

export const dynamic = "force-dynamic";

type Card = {
  code: string;
  name: string;
  market: string;
  sector: string;
  price: number;
  change: number;
  changePct: number;
  tone: "pos" | "neg" | "neu";
};

async function buildCards(): Promise<{ cards: Card[]; source: "db" | "fixture"; date: string | null }> {
  // 1순위 DB
  try {
    const map = await fetchAllDailyQuotes();
    if (map.size > 0) {
      const cards: Card[] = UNIVERSE.map((e) => {
        const q = map.get(e.code);
        if (!q) {
          return {
            code: e.code,
            name: e.name,
            market: e.market,
            sector: e.sector,
            price: 0,
            change: 0,
            changePct: 0,
            tone: "neu" as const,
          };
        }
        const change = q.last.close - q.prev.close;
        const changePct = q.prev.close ? (change / q.prev.close) * 100 : 0;
        return {
          code: e.code,
          name: e.name,
          market: e.market,
          sector: e.sector,
          price: q.last.close,
          change,
          changePct,
          tone: change > 0 ? "pos" : change < 0 ? "neg" : "neu",
        };
      });
      // 모든 universe code의 last timestamp 중 가장 최근
      let latest: Date | null = null;
      for (const v of map.values()) {
        if (!latest || v.last.timestamp > latest) latest = v.last.timestamp;
      }
      return {
        cards,
        source: "db",
        date: latest ? latest.toISOString().slice(0, 10) : null,
      };
    }
  } catch {
    // fall through
  }

  // 폴백 fixture
  const cards: Card[] = UNIVERSE.map((e) => {
    const bars = getOhlcvSlice(e.code, "1Y") ?? [];
    const last = bars[bars.length - 1];
    const prev = bars[bars.length - 2];
    const price = last?.close ?? 0;
    const change = last && prev ? last.close - prev.close : 0;
    const changePct = prev ? (change / prev.close) * 100 : 0;
    return {
      code: e.code,
      name: e.name,
      market: e.market,
      sector: e.sector,
      price,
      change,
      changePct,
      tone: change > 0 ? "pos" : change < 0 ? "neg" : "neu",
    };
  });
  const lastBar = getOhlcvSlice(UNIVERSE[0].code, "1Y")?.slice(-1)[0];
  return {
    cards,
    source: "fixture",
    date: lastBar?.date ?? null,
  };
}

type PageProps = {
  searchParams: Promise<{ sector?: string }>;
};

function isSector(v: string | undefined): v is Sector {
  return !!v && (SECTORS as readonly string[]).includes(v);
}

export default async function ExplorePage({ searchParams }: PageProps) {
  const { cards, source, date } = await buildCards();
  const sourceLabel = source === "db" ? "일봉 시세 (DB)" : "대체 산출 데이터";
  const sp = await searchParams;
  const selectedSector = isSector(sp.sector) ? sp.sector : undefined;
  const filteredCards = selectedSector
    ? cards.filter((c) => c.sector === selectedSector)
    : cards;

  return (
    <main className="explore-page explore-shell">
      <div className="explore-main">
        <section className="explore-intro card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">EXP</span>종목 탐색
            </div>
            <div className="card-meta">
              선정 50종목 · 섹터 12종 · 출처 {sourceLabel}
              {date ? ` · 거래일 ${date}` : ""}
            </div>
          </div>
          <div className="muted">
            카드를 클릭하면 종목 상세 페이지로 이동합니다. 상단 헤더 검색창에서도
            종목명·코드·별칭으로 즉시 검색할 수 있습니다.
          </div>
          <div className="explore-sector-toggle">
            <Link
              href="/explore"
              className={`sector-tab${!selectedSector ? " is-active" : ""}`}
            >
              전체 ({cards.length})
            </Link>
            {SECTORS.map((s) => {
              const count = cards.filter((c) => c.sector === s).length;
              if (count === 0) return null;
              return (
                <Link
                  key={s}
                  href={`/explore?sector=${encodeURIComponent(s)}`}
                  className={`sector-tab${selectedSector === s ? " is-active" : ""}`}
                >
                  {s} ({count})
                </Link>
              );
            })}
          </div>
        </section>

        {SECTORS.map((sector) => {
          if (selectedSector && sector !== selectedSector) return null;
          const list = filteredCards.filter((c) => c.sector === sector);
          if (list.length === 0) return null;
          return (
            <section key={sector} className="explore-sector card">
              <div className="card-header">
                <div className="card-title">
                  <span className="widget-id">SEC</span>
                  {sector}
                </div>
                <div className="card-meta">{list.length}종목</div>
              </div>
              <div className="explore-grid">
                {list.map((c) => (
                  <Link
                    key={c.code}
                    href={`/stock/${c.code}`}
                    className="explore-card"
                  >
                    <div className="ec-top">
                      <span className="ec-name">{c.name}</span>
                      <span
                        className={`ec-market m-${c.market.toLowerCase()}`}
                      >
                        {c.market}
                      </span>
                    </div>
                    <div className="ec-mid">
                      <span className="ec-code">{c.code}</span>
                      <span className="ec-price num">
                        {c.price.toLocaleString("ko-KR", {
                          maximumFractionDigits: 0,
                        })}
                      </span>
                    </div>
                    <div className={`ec-change num ${c.tone}`}>
                      {c.change > 0 ? "+" : c.change < 0 ? "−" : ""}
                      {Math.abs(c.changePct).toFixed(2)}%
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <aside className="explore-chat-area">
        <ExploreChatPanel selectedSector={selectedSector} />
      </aside>
    </main>
  );
}
