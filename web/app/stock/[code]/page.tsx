/**
 * /stock/[code] — Phase 1 scaffold (ADR-006).
 *
 * 레이아웃:
 *   ┌─ Header (StockSearch) ──────────────────────────────────┐
 *   │ Quote header (이름·코드·현재가·등락·시총·섹터)          │
 *   ├──────────────────────────────────────┬─────────────────┤
 *   │  메인 차트 placeholder (65%, Phase 2) │  AI 채팅 (35%)  │
 *   │                                       │  (Phase 4 활성) │
 *   └──────────────────────────────────────┴─────────────────┘
 *
 * 데이터:
 *   - universe 매칭 → 종목 메타 (name, market, sector)
 *   - 합성 OHLCV 마지막 봉 → 현재가, 전일 대비 (synthetic.ts → snapshot.ts)
 *   - StockNote DB 분봉 fetch는 Phase 2 (lightweight-charts) + 데이터 수집 단계 완료 후
 *
 * 미매칭 코드 → notFound() (Next.js 16 not-found.tsx 폴백 또는 기본 404)
 */

import { notFound } from "next/navigation";
import { findByCode } from "@/lib/routing/universe";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { fetchOhlcvByCode } from "@/lib/data/db";
import { WatchlistButton } from "@/app/components/watchlist-button";
import { StockDetailClient } from "./stock-detail-client";

type PageProps = {
  params: Promise<{ code: string }>;
};

type Quote = {
  price: number;
  prevClose: number;
  date: string;
  source: "db" | "fixture";
};

async function loadQuote(code: string): Promise<Quote | null> {
  // 1순위: DB 일봉
  try {
    const rows = await fetchOhlcvByCode(code, "1D", { limit: 2 });
    if (rows.length >= 2) {
      const [prev, last] = rows;
      return {
        price: last.close,
        prevClose: prev.close,
        date: last.timestamp.toISOString().slice(0, 10),
        source: "db",
      };
    }
  } catch {
    // DB 실패 → fixture
  }
  // 폴백: 합성
  const bars = getOhlcvSlice(code, "1Y") ?? [];
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  if (!last || !prev) return null;
  return {
    price: last.close,
    prevClose: prev.close,
    date: last.date,
    source: "fixture",
  };
}

export default async function StockDetailPage({ params }: PageProps) {
  const { code } = await params;
  const entry = findByCode(code);
  if (!entry) {
    notFound();
  }

  const quote = await loadQuote(entry.code);
  const price = quote?.price ?? 0;
  const prevClose = quote?.prevClose ?? 0;
  const change = quote ? price - prevClose : 0;
  const changePct = prevClose ? (change / prevClose) * 100 : 0;
  const tone = change > 0 ? "pos" : change < 0 ? "neg" : "neu";
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";
  const dataDate = quote?.date ?? "—";
  const sourceLabel = quote?.source === "db" ? "StockNote DB" : "대체 산출 데이터";

  return (
    <main className="stock-page">
      {/* 헤더는 layout.tsx GlobalHeader. dataDate는 quote-meta에 표시(아래). */}
      <section className="card quote-header">
        <div className="quote-top">
          <div className="quote-name-block">
            <h1 className="quote-name">{entry.name}</h1>
            <span className="quote-code">{entry.code}</span>
            <span className={`quote-market m-${entry.market.toLowerCase()}`}>
              {entry.market}
            </span>
            <span className="quote-sector">{entry.sector}</span>
          </div>
          <div className="quote-price-block">
            <div className="quote-price num">
              {price.toLocaleString("ko-KR", { maximumFractionDigits: 0 })}
            </div>
            <div className={`quote-change ${tone}`}>
              <span className="num">
                {sign}
                {Math.abs(change).toLocaleString("ko-KR", {
                  maximumFractionDigits: 0,
                })}
              </span>
              <span className="num">
                ({sign}
                {Math.abs(changePct).toFixed(2)}%)
              </span>
            </div>
            <WatchlistButton code={entry.code} name={entry.name} />
          </div>
        </div>
        <div className="quote-meta">
          <span>전일 종가 {prevClose ? prevClose.toLocaleString("ko-KR") : "—"}</span>
          <span>·</span>
          <span>거래일 기준 {dataDate}</span>
          <span>·</span>
          <span>출처 {sourceLabel}</span>
        </div>
      </section>

      {/* 메인 영역: 차트 65 + 채팅 35 */}
      <StockDetailClient
        stockCode={entry.code}
        stockName={entry.name}
        sector={entry.sector}
      />
    </main>
  );
}
