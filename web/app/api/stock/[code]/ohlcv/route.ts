/**
 * GET /api/stock/[code]/ohlcv?interval=1m|5m|30m|1h|1D|1W|1MO[&limit=N]
 *
 * - KIS Open API(`stock_prices`)를 1순위로 조회.
 * - DB 미적재(예: 1M ETL 안 된 종목·인터벌)나 연결 실패 시
 *   합성 일봉 fixture(`lib/data/synthetic.ts`)로 폴백 — 단, 분봉은 폴백 불가하므로 빈 배열.
 *
 * 응답:
 *   {
 *     code, interval,
 *     source: "db" | "fixture",
 *     bars: [{ time, open, high, low, close, volume }],
 *     fetched_at, count
 *   }
 *   `time`은 lightweight-charts 입력 그대로 — 일/주/월봉은 "YYYY-MM-DD",
 *   분봉/시간봉은 UNIX seconds (UTC).
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { findByCode } from "@/lib/routing/universe";
import { fetchOhlcvByCode, type DbInterval } from "@/lib/data/db";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { lookupStockMeta } from "@/lib/data/stock-meta";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Interval = "1m" | "5m" | "30m" | "1h" | "1D" | "1W" | "1MO";

const ALLOWED: ReadonlySet<Interval> = new Set([
  "1m",
  "5m",
  "30m",
  "1h",
  "1D",
  "1W",
  "1MO",
]);

const TO_DB: Record<Interval, DbInterval> = {
  "1m": "1M",
  "5m": "5M",
  "30m": "30M",
  "1h": "1H",
  "1D": "1D",
  "1W": "1W",
  "1MO": "1MO",
};

const INTRADAY: ReadonlySet<Interval> = new Set(["1m", "5m", "30m", "1h"]);

type Bar = {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/stock/[code]/ohlcv">,
) {
  const { code } = await ctx.params;
  // KR universe(50종) → DB stocks(US/Crypto 등) 순으로 lookup.
  const krMeta = findByCode(code);
  const meta = krMeta ?? (await lookupStockMeta(code).catch(() => null));
  if (!meta) {
    return NextResponse.json(
      { error: "unknown_code", code },
      { status: 404 },
    );
  }

  const url = request.nextUrl;
  const intervalRaw = url.searchParams.get("interval") ?? "1D";
  const interval = intervalRaw as Interval;
  if (!ALLOWED.has(interval)) {
    return NextResponse.json(
      {
        error: "invalid_interval",
        interval: intervalRaw,
        allowed: Array.from(ALLOWED),
      },
      { status: 400 },
    );
  }

  const limitRaw = Number(url.searchParams.get("limit") ?? "");
  // 인터벌별 default — 1Y full 적재량을 반영. 명시 limit이 있으면 그대로.
  const DEFAULT_LIMIT_BY_INTERVAL: Record<Interval, number> = {
    "1m":  30000,
    "5m":  25000,  // 1Y intraday full
    "30m": 5000,
    "1h":  3000,
    "1D":  500,
    "1W":  200,
    "1MO": 100,
  };
  const limit = Number.isFinite(limitRaw) && limitRaw > 0
    ? limitRaw
    : DEFAULT_LIMIT_BY_INTERVAL[interval];

  // 1순위: DB
  let bars: Bar[] = [];
  let source: "db" | "fixture" = "db";
  try {
    const rows = await fetchOhlcvByCode(meta.code, TO_DB[interval], { limit });
    if (rows.length > 0) {
      bars = rows.map((r) => ({
        time: INTRADAY.has(interval)
          ? Math.floor(r.timestamp.getTime() / 1000)
          : toIsoDate(r.timestamp),
        open: r.open,
        high: r.high,
        low: r.low,
        close: r.close,
        volume: r.volume,
      }));
    }
  } catch (e) {
    console.warn("[ohlcv] DB fetch failed, falling back to fixture", e);
  }

  // 폴백: 합성 일봉 (인트라데이는 폴백 없음 → 빈 배열)
  if (bars.length === 0 && !INTRADAY.has(interval)) {
    source = "fixture";
    const fb = getOhlcvSlice(meta.code, "1Y") ?? [];
    if (interval === "1D") {
      bars = fb.map((b) => ({
        time: b.date,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      }));
    } else if (interval === "1W") {
      bars = resampleWeekly(fb);
    } else if (interval === "1MO") {
      bars = resampleMonthly(fb);
    }
  } else if (bars.length === 0 && INTRADAY.has(interval)) {
    source = "fixture";
  }

  return NextResponse.json(
    {
      code: meta.code,
      name: meta.name,
      interval,
      source,
      bars,
      count: bars.length,
      fetched_at: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
  );
}

function toIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type DailyBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

function isoWeekKey(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  const dow = d.getUTCDay() || 7;
  if (dow !== 1) d.setUTCDate(d.getUTCDate() - (dow - 1));
  return d.toISOString().slice(0, 10);
}

function resampleWeekly(daily: readonly DailyBar[]): Bar[] {
  return groupResample(daily, isoWeekKey);
}

function resampleMonthly(daily: readonly DailyBar[]): Bar[] {
  return groupResample(daily, (date) => date.slice(0, 7) + "-01");
}

function groupResample(
  daily: readonly DailyBar[],
  keyFn: (date: string) => string,
): Bar[] {
  const buckets = new Map<string, DailyBar[]>();
  for (const b of daily) {
    const k = keyFn(b.date);
    let arr = buckets.get(k);
    if (!arr) {
      arr = [];
      buckets.set(k, arr);
    }
    arr.push(b);
  }
  const out: Bar[] = [];
  const keys = Array.from(buckets.keys()).sort();
  for (const k of keys) {
    const group = buckets.get(k)!;
    let high = -Infinity;
    let low = Infinity;
    let volume = 0;
    for (const g of group) {
      if (g.high > high) high = g.high;
      if (g.low < low) low = g.low;
      volume += g.volume;
    }
    out.push({
      time: k,
      open: group[0].open,
      high,
      low,
      close: group[group.length - 1].close,
      volume,
    });
  }
  return out;
}
