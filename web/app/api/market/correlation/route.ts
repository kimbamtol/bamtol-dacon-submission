/**
 * GET /api/market/correlation — 50종목 1Y 상관관계 매트릭스.
 *
 * 모듈 캐시 1일 TTL (server-only, 단일 systemd 인스턴스).
 */

import { getCorrelationMatrix } from "@/lib/market/correlation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const m = await getCorrelationMatrix();
  return Response.json(m, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
