/**
 * 시장(KR/US/CRYPTO)별 종목 시세 + top gainers.
 *
 * fetchAllDailyQuotes(KR universe 한정) 와 별개로 stocks 테이블의 market 컬럼을 이용해
 * 모든 자산군의 등락률을 계산. /market Overview의 시장별 top N 표시용.
 */

import "server-only";
import { getPool } from "@/lib/data/db";
import { findByCode } from "@/lib/routing/universe";

export type MarketBucket = "KR" | "US" | "CRYPTO";
export type StockMarket = "KOSPI" | "KOSDAQ" | "NYSE" | "NASDAQ" | "CRYPTO";

const BUCKET_BY_MARKET: Record<StockMarket, MarketBucket> = {
  KOSPI: "KR",
  KOSDAQ: "KR",
  NYSE: "US",
  NASDAQ: "US",
  CRYPTO: "CRYPTO",
};

export type Quote = {
  code: string;
  name: string;
  market: StockMarket;
  bucket: MarketBucket;
  sector: string;
  last: number;
  prev: number;
  change: number;
  changePct: number;
  asOf: string; // YYYY-MM-DD
};

const TTL_MS = 30 * 60 * 1000;
let cached: { value: Quote[]; at: number } | null = null;
let pending: Promise<Quote[]> | null = null;

export async function getAllMarketsQuotes(force = false): Promise<Quote[]> {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (pending) return pending;
  pending = compute();
  try {
    const v = await pending;
    cached = { value: v, at: Date.now() };
    return v;
  } finally {
    pending = null;
  }
}

/** 캐시 무효화 — ingest timer ExecStartPost가 호출. pending도 함께 클리어해 stale write 회피. */
export function invalidateQuotesCache(): void {
  cached = null;
  pending = null;
}

async function compute(): Promise<Quote[]> {
  const sql = `
    SELECT code, name, market, sector, timestamp, close, rn
    FROM (
      SELECT s.code, s.name, s.market::text AS market, s.sector,
             p.timestamp, p.close,
             ROW_NUMBER() OVER (PARTITION BY s.code ORDER BY p.timestamp DESC) AS rn
      FROM stock_prices p
      JOIN stocks s ON s.id = p.stock_id
      WHERE p.interval = '1D'
    ) t
    WHERE t.rn <= 2
    ORDER BY code, timestamp ASC
  `;
  const res = await getPool().query<{
    code: string;
    name: string;
    market: StockMarket;
    sector: string;
    timestamp: Date;
    close: string;
    rn: string;
  }>(sql);

  const buckets = new Map<string, typeof res.rows>();
  for (const r of res.rows) {
    let arr = buckets.get(r.code);
    if (!arr) {
      arr = [];
      buckets.set(r.code, arr);
    }
    arr.push(r);
  }
  const out: Quote[] = [];
  for (const [, rows] of buckets) {
    if (rows.length < 2) continue;
    const [prev, last] = rows;
    const lastClose = Number(last.close);
    const prevClose = Number(prev.close);
    const change = lastClose - prevClose;
    const changePct = prevClose !== 0 ? (change / prevClose) * 100 : 0;
    // KR 종목은 stocks.sector가 비어있을 수 있음 → universe에서 보강.
    const bucket = BUCKET_BY_MARKET[last.market];
    let sector = last.sector ?? "";
    if (!sector && bucket === "KR") {
      const u = findByCode(last.code);
      if (u) sector = u.sector;
    }
    out.push({
      code: last.code,
      name: last.name,
      market: last.market,
      bucket,
      sector,
      last: lastClose,
      prev: prevClose,
      change,
      changePct,
      asOf: last.timestamp.toISOString().slice(0, 10),
    });
  }
  return out;
}

export function topGainers(quotes: Quote[], bucket: MarketBucket, n = 5): Quote[] {
  return quotes
    .filter((q) => q.bucket === bucket)
    .slice()
    .sort((a, b) => b.changePct - a.changePct)
    .slice(0, n);
}

export function quotesByBucket(quotes: Quote[], bucket: MarketBucket): Quote[] {
  return quotes.filter((q) => q.bucket === bucket);
}

export function getLatestDataDate(quotes: Quote[]): string | null {
  if (quotes.length === 0) return null;
  let max: string | null = null;
  for (const q of quotes) {
    if (max === null || q.asOf > max) max = q.asOf;
  }
  return max;
}
