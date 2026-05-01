/**
 * stocks 테이블 메타 lookup (server-only).
 *
 * lib/routing/universe.ts의 KR universe(50종) findByCode 로 못 찾은 종목
 * (US 50, Crypto 4 등)을 DB에서 조회.
 *
 * 통화/포맷 분기는 market 컬럼 기반:
 *   - KOSPI/KOSDAQ → KRW
 *   - NYSE/NASDAQ/CRYPTO → USD
 */

import "server-only";
import { getPool } from "@/lib/data/db";

export type StockMetaMarket = "KOSPI" | "KOSDAQ" | "NYSE" | "NASDAQ" | "CRYPTO";
export type Currency = "KRW" | "USD";

export type StockMeta = {
  code: string;
  name: string;
  market: StockMetaMarket;
  sector: string;
  currency: Currency;
};

const CURRENCY_BY_MARKET: Record<StockMetaMarket, Currency> = {
  KOSPI: "KRW",
  KOSDAQ: "KRW",
  NYSE: "USD",
  NASDAQ: "USD",
  CRYPTO: "USD",
};

export async function lookupStockMeta(code: string): Promise<StockMeta | null> {
  const res = await getPool().query<{
    code: string;
    name: string;
    market: StockMetaMarket;
    sector: string;
  }>(
    `SELECT code, name, market::text AS market, sector
       FROM stocks
      WHERE code = $1
      LIMIT 1`,
    [code],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    code: row.code,
    name: row.name,
    market: row.market,
    sector: row.sector ?? "",
    currency: CURRENCY_BY_MARKET[row.market],
  };
}

export function formatPrice(price: number, currency: Currency): string {
  if (currency === "USD") {
    return `$${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  return price.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}

export function formatChange(change: number, currency: Currency): string {
  const abs = Math.abs(change);
  if (currency === "USD") {
    return `$${abs.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  return abs.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}
