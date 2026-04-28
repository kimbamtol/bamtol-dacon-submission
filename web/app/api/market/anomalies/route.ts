/**
 * GET /api/market/anomalies — 4 룰 이상징후 탐지 결과.
 *
 * 모듈 캐시 1시간 TTL. 단일 systemd 인스턴스.
 */

import { getAnomalies } from "@/lib/market/anomalies";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const a = await getAnomalies();
  return Response.json(a, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
