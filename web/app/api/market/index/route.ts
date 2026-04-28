/**
 * GET /api/market/index?period=1M|3M|1Y — KOSPI/KOSDAQ 합성 지수 시계열.
 *
 * 데이터 출처: lib/data/snapshot.ts (universe OHLCV 동일 가중 평균).
 * 응답:
 *   {
 *     period,
 *     kospi: [{ date, close }],
 *     kosdaq: [{ date, close }],
 *     pct: { kospi: number, kosdaq: number }   // 기간 시작 대비 누적 등락률(%)
 *   }
 */

import type { NextRequest } from "next/server";
import { getMarketIndexSlice } from "@/lib/data/snapshot";
import type { Period } from "@/lib/routing/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED: ReadonlySet<Period> = new Set(["1W", "1M", "30D", "3M", "1Y", "ALL"]);

export async function GET(request: NextRequest) {
  const periodRaw = request.nextUrl.searchParams.get("period") ?? "3M";
  const period = ALLOWED.has(periodRaw as Period) ? (periodRaw as Period) : "3M";

  const { kospi, kosdaq } = getMarketIndexSlice(period);

  const kospiOut = kospi.map((b) => ({ date: b.date, close: b.close }));
  const kosdaqOut = kosdaq.map((b) => ({ date: b.date, close: b.close }));

  const pct = {
    kospi: kospi.length >= 2 ? ((kospi[kospi.length - 1].close - kospi[0].close) / kospi[0].close) * 100 : 0,
    kosdaq: kosdaq.length >= 2 ? ((kosdaq[kosdaq.length - 1].close - kosdaq[0].close) / kosdaq[0].close) * 100 : 0,
  };

  return Response.json(
    { period, kospi: kospiOut, kosdaq: kosdaqOut, pct },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
  );
}
