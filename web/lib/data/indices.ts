/**
 * 5개 지수 (KOSPI/KOSDAQ/SPX/IXIC/CRYPTO_CAP) 메타 + 최근 값 + sparkline.
 *
 * 데이터 출처: indices + index_values (Phase 0 ETL: indices_ingest.py).
 * 캐시: TTL 30분 (timer 갱신 주기에 맞춤).
 */

import "server-only";
import { getPool } from "@/lib/data/db";

export type IndexMarket = "KR" | "US" | "GLOBAL";

export type IndexSparkPoint = {
  date: string; // YYYY-MM-DD
  value: number;
};

export type IndexCard = {
  code: string;
  name: string;
  market: IndexMarket;
  unit: string;
  source: string;
  /** 최신 값. */
  value: number;
  /** 직전 값 대비 변화. */
  change: number;
  changePct: number;
  /** 최근 ~30일 sparkline. */
  history: IndexSparkPoint[];
  /** 최신 timestamp. */
  asOf: string; // ISO date
  /** crypto_cap 의 BTC dominance 등 보조 정보. */
  extra: Record<string, unknown> | null;
};

const TTL_MS = 30 * 60 * 1000;
let cached: { value: IndexCard[]; at: number } | null = null;
let pending: Promise<IndexCard[]> | null = null;

export async function getIndices(force = false): Promise<IndexCard[]> {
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
export function invalidateIndicesCache(): void {
  cached = null;
  pending = null;
}

async function compute(): Promise<IndexCard[]> {
  const pool = getPool();
  const meta = await pool.query<{
    code: string;
    name: string;
    market: IndexMarket;
    source: string;
    unit: string;
  }>(
    `SELECT code, name, market, source, unit FROM indices ORDER BY market, code`,
  );

  const out: IndexCard[] = [];
  for (const m of meta.rows) {
    const rows = await pool.query<{
      ts: Date;
      v: string;
      extra: Record<string, unknown> | null;
    }>(
      `SELECT timestamp AS ts, value AS v, extra
         FROM index_values
        WHERE index_code = $1
        ORDER BY timestamp DESC
        LIMIT 60`,
      [m.code],
    );
    if (rows.rows.length === 0) continue;
    const series = rows.rows.slice().reverse();
    const last = series[series.length - 1];
    const prev = series.length >= 2 ? series[series.length - 2] : null;
    const value = Number(last.v);
    const prevValue = prev ? Number(prev.v) : value;
    const change = value - prevValue;
    const changePct = prevValue !== 0 ? (change / prevValue) * 100 : 0;
    out.push({
      code: m.code,
      name: m.name,
      market: m.market,
      unit: m.unit,
      source: m.source,
      value,
      change,
      changePct,
      history: series.slice(-30).map((r) => ({
        date: r.ts.toISOString().slice(0, 10),
        value: Number(r.v),
      })),
      asOf: last.ts.toISOString(),
      extra: last.extra ?? null,
    });
  }
  return out;
}
