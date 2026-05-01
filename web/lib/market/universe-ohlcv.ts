/**
 * 50종목 universe OHLCV bulk fetch (server-only).
 *
 * correlation.ts / anomalies.ts 가 공유하는 단일 데이터 레이어.
 * - DB 우선 (`fetchOhlcvByCode` 50회 병렬, pool max=4 큐잉 OK)
 * - 모듈 캐시 1일 TTL
 * - in-flight Promise stampede 가드
 * - 누락 종목은 snapshot 합성 폴백 (개별 단위)
 */

import "server-only";
import { fetchOhlcvByCode, type OhlcvRow } from "@/lib/data/db";
import { getOhlcvAll } from "@/lib/data/snapshot";
import { UNIVERSE } from "@/lib/routing/universe";

export type DailyBar = {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type UniverseOhlcv = {
  /** 종목별 일봉 시리즈 (ASC). */
  byCode: Map<string, DailyBar[]>;
  /** universe 첫/마지막 거래일 (가장 데이터 많은 종목 기준). */
  startDate: string | null;
  endDate: string | null;
  /** 캐시 생성 시각 (UTC ISO). */
  generatedAt: string;
};

const TTL_MS = 24 * 60 * 60 * 1000;

let cached: { value: UniverseOhlcv; at: number } | null = null;
let pending: Promise<UniverseOhlcv> | null = null;

export async function getUniverseDailyOhlcv(
  force = false,
): Promise<UniverseOhlcv> {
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
export function invalidateUniverseCache(): void {
  cached = null;
  pending = null;
}

async function compute(): Promise<UniverseOhlcv> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 380);

  const codes = UNIVERSE.map((u) => u.code);
  const dbResults = await Promise.all(
    codes.map(async (c) => {
      try {
        const rows = await fetchOhlcvByCode(c, "1D", { from: since, limit: 400 });
        return { code: c, rows };
      } catch {
        return { code: c, rows: [] as OhlcvRow[] };
      }
    }),
  );

  const synthetic = getOhlcvAll("1Y");
  const byCode = new Map<string, DailyBar[]>();

  for (const { code, rows } of dbResults) {
    let bars: DailyBar[] = rows.map((r) => ({
      date: r.timestamp.toISOString().slice(0, 10),
      open: r.open,
      high: r.high,
      low: r.low,
      close: r.close,
      volume: r.volume,
    }));
    if (bars.length < 60) {
      const syn = synthetic.get(code);
      if (syn && syn.length >= 60) {
        bars = syn.map((b) => ({
          date: b.date,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
        }));
      }
    }
    byCode.set(code, bars);
  }

  let startDate: string | null = null;
  let endDate: string | null = null;
  for (const bars of byCode.values()) {
    if (bars.length === 0) continue;
    if (startDate == null || bars[0].date < startDate) startDate = bars[0].date;
    if (endDate == null || bars[bars.length - 1].date > endDate)
      endDate = bars[bars.length - 1].date;
  }

  return {
    byCode,
    startDate,
    endDate,
    generatedAt: new Date().toISOString(),
  };
}
