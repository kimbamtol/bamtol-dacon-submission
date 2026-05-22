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
 *   - KIS Open API 분봉 fetch는 Phase 2 (lightweight-charts) + 데이터 수집 단계 완료 후
 *
 * 미매칭 코드 → notFound() (Next.js 16 not-found.tsx 폴백 또는 기본 404)
 */

import { notFound } from "next/navigation";
import { findByCode } from "@/lib/routing/universe";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { fetchOhlcvByCode } from "@/lib/data/db";
import { lookupStockMeta, type Currency } from "@/lib/data/stock-meta";
import { getUsdKrw } from "@/lib/data/fx";
import { StockPageClient } from "./stock-page-client";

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

type ResolvedEntry = {
  code: string;
  name: string;
  market: string;       // KOSPI/KOSDAQ/NYSE/NASDAQ/CRYPTO
  sector: string;
  currency: Currency;   // KRW | USD
  source: "kr-universe" | "db";
};

async function resolveEntry(code: string): Promise<ResolvedEntry | null> {
  const kr = findByCode(code);
  if (kr) {
    return {
      code: kr.code,
      name: kr.name,
      market: kr.market,
      sector: kr.sector,
      currency: "KRW",
      source: "kr-universe",
    };
  }
  const db = await lookupStockMeta(code).catch(() => null);
  if (db) {
    return {
      code: db.code,
      name: db.name,
      market: db.market,
      sector: db.sector,
      currency: db.currency,
      source: "db",
    };
  }
  return null;
}

export default async function StockDetailPage({ params }: PageProps) {
  const { code } = await params;
  const entry = await resolveEntry(code);
  if (!entry) {
    notFound();
  }

  const [quote, fx] = await Promise.all([
    loadQuote(entry.code),
    getUsdKrw(),
  ]);

  return (
    <StockPageClient
      entry={{
        code: entry.code,
        name: entry.name,
        market: entry.market,
        sector: entry.sector,
        currency: entry.currency,
      }}
      quote={{
        price: quote?.price ?? 0,
        prevClose: quote?.prevClose ?? 0,
        date: quote?.date ?? "—",
        source: quote?.source ?? "none",
      }}
      fxRate={fx.rate}
    />
  );
}
