/**
 * GET /api/fx — 현재 USD/KRW 환율.
 *
 * 응답:
 *   { pair: "USD_KRW", rate: 1475.68, asOf: "2026-04-30", source: "db"|"env-fallback" }
 *
 * 캐시:
 *   - server: module-level, TTL 10분 (lib/data/fx.ts)
 *   - HTTP: Cache-Control public, max-age=300
 */

import { NextResponse } from "next/server";
import { getUsdKrw } from "@/lib/data/fx";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const fx = await getUsdKrw();
  return NextResponse.json(fx, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
