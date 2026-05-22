/**
 * Bucket(KR/US/Crypto)별 1Y OHLCV 통합 페치.
 *
 * - KR: 기존 getUniverseDailyOhlcv() 재사용 (캐시 보존)
 * - US/Crypto: DB stocks 테이블에서 bucket 코드 추출 후 fetchOhlcvByCode 병렬
 * - 모듈 캐시 1일 TTL, in-flight 가드
 */

import "server-only";
import { fetchOhlcvByCode, getPool } from "@/lib/data/db";
import { getUniverseDailyOhlcv, type DailyBar } from "./universe-ohlcv";
import { UNIVERSE } from "@/lib/routing/universe";

export type BucketKind = "KR" | "US" | "CRYPTO";

const MARKETS_BY_BUCKET: Record<BucketKind, string[]> = {
  KR: ["KOSPI", "KOSDAQ"],
  US: ["NYSE", "NASDAQ"],
  CRYPTO: ["CRYPTO"],
};

export type BucketStockMeta = {
  code: string;
  name: string;
  sector: string;
  market: string;
  bucket: BucketKind;
};

export type BucketOhlcv = {
  bucket: BucketKind;
  metas: BucketStockMeta[];
  byCode: Map<string, DailyBar[]>;
  generatedAt: string;
};

const TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<BucketKind, { value: BucketOhlcv; at: number }>();
const pending = new Map<BucketKind, Promise<BucketOhlcv>>();

export async function getBucketOhlcv(bucket: BucketKind): Promise<BucketOhlcv> {
  const cached = cache.get(bucket);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const inflight = pending.get(bucket);
  if (inflight) return inflight;
  const p = compute(bucket);
  pending.set(bucket, p);
  try {
    const v = await p;
    cache.set(bucket, { value: v, at: Date.now() });
    return v;
  } finally {
    pending.delete(bucket);
  }
}

async function compute(bucket: BucketKind): Promise<BucketOhlcv> {
  if (bucket === "KR") {
    // KR은 기존 universe-ohlcv 재사용 (50종 캐시 보존)
    const u = await getUniverseDailyOhlcv();
    const metas: BucketStockMeta[] = UNIVERSE.map((x) => ({
      code: x.code,
      name: x.name,
      sector: x.sector,
      market: x.market,
      bucket: "KR" as const,
    }));
    return {
      bucket,
      metas,
      byCode: u.byCode,
      generatedAt: u.generatedAt,
    };
  }

  // US/Crypto: stocks 테이블에서 bucket 코드 + 메타 조회
  const markets = MARKETS_BY_BUCKET[bucket];
  const metaRes = await getPool().query<{
    code: string;
    name: string;
    market: string;
    sector: string | null;
  }>(
    `SELECT code, name, market::text AS market, sector
       FROM stocks
      WHERE market::text = ANY($1::text[])
      ORDER BY code`,
    [markets],
  );
  const metas: BucketStockMeta[] = metaRes.rows.map((r) => ({
    code: r.code,
    name: r.name,
    sector: r.sector ?? "",
    market: r.market,
    bucket,
  }));

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 380);

  const ohlcvResults = await Promise.all(
    metas.map(async (m) => {
      try {
        const rows = await fetchOhlcvByCode(m.code, "1D", { from: since, limit: 400 });
        const bars: DailyBar[] = rows.map((r) => ({
          date: r.timestamp.toISOString().slice(0, 10),
          open: r.open,
          high: r.high,
          low: r.low,
          close: r.close,
          volume: r.volume,
        }));
        return { code: m.code, bars };
      } catch {
        return { code: m.code, bars: [] as DailyBar[] };
      }
    }),
  );
  const byCode = new Map<string, DailyBar[]>();
  for (const { code, bars } of ohlcvResults) {
    if (bars.length >= 60) byCode.set(code, bars);
  }

  return {
    bucket,
    metas: metas.filter((m) => byCode.has(m.code)),
    byCode,
    generatedAt: new Date().toISOString(),
  };
}

export function invalidateBucketOhlcvCache(bucket?: BucketKind): void {
  if (bucket) {
    cache.delete(bucket);
    pending.delete(bucket);
  } else {
    cache.clear();
    pending.clear();
  }
}

export function bucketOf(market: string): BucketKind {
  if (market === "KOSPI" || market === "KOSDAQ") return "KR";
  if (market === "NYSE" || market === "NASDAQ") return "US";
  return "CRYPTO";
}
