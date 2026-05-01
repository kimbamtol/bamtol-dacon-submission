/**
 * USD/KRW 환율 캐시 — module-level memoization (TTL 10분).
 *
 * - DB `index_values` 테이블에서 code='USD_KRW' 최신 1행 조회.
 * - 실패 시 env NEXT_PUBLIC_DEMO_USD_KRW (서버는 DEMO_USD_KRW 우선) fallback.
 * - 통화 토글 UI에서 사용. 실시간 정확도보다 안정적 표시 우선.
 */

import { getPool } from "./db";

export type FxRate = {
  pair: "USD_KRW";
  rate: number;
  asOf: string; // ISO date
  source: "db" | "env-fallback";
};

const TTL_MS = 10 * 60 * 1000;
const FALLBACK_RATE = 1450; // demo 안전값

let cached: { value: FxRate; expiresAt: number } | null = null;
let pending: Promise<FxRate> | null = null;

export function invalidateFxCache(): void {
  cached = null;
  pending = null;
}

async function loadFromDb(): Promise<FxRate | null> {
  try {
    const pool = getPool();
    const r = await pool.query<{ timestamp: Date; value: string }>(
      `SELECT timestamp, value
       FROM index_values
       WHERE index_code = 'USD_KRW'
       ORDER BY timestamp DESC
       LIMIT 1`,
    );
    if (r.rows.length === 0) return null;
    const row = r.rows[0];
    const rate = Number(row.value);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    return {
      pair: "USD_KRW",
      rate,
      asOf: row.timestamp.toISOString().slice(0, 10),
      source: "db",
    };
  } catch (e) {
    console.warn("[fx] DB read failed", e);
    return null;
  }
}

function envFallback(): FxRate {
  const raw = process.env.DEMO_USD_KRW ?? process.env.NEXT_PUBLIC_DEMO_USD_KRW;
  const parsed = raw ? Number(raw) : NaN;
  return {
    pair: "USD_KRW",
    rate: Number.isFinite(parsed) && parsed > 0 ? parsed : FALLBACK_RATE,
    asOf: new Date().toISOString().slice(0, 10),
    source: "env-fallback",
  };
}

export async function getUsdKrw(): Promise<FxRate> {
  const now = Date.now();
  if (cached && cached.expiresAt > now) return cached.value;
  if (pending) return pending;

  pending = (async () => {
    const v = (await loadFromDb()) ?? envFallback();
    cached = { value: v, expiresAt: now + TTL_MS };
    pending = null;
    return v;
  })();
  return pending;
}
