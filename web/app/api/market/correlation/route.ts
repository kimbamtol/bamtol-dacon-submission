/**
 * GET /api/market/correlation — 50종목 1Y 상관관계 매트릭스.
 *   - 기본: 전체 50x50
 *   - ?sector=<섹터명>: 같은 섹터 종목만의 부분 매트릭스 (≥2종 필요)
 *
 * 모듈 캐시 1일 TTL (server-only, 단일 systemd 인스턴스).
 */

import {
  getCorrelationMatrix,
  getSectorCorrelationMatrix,
} from "@/lib/market/correlation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sector = url.searchParams.get("sector");
  if (sector) {
    const sub = await getSectorCorrelationMatrix(sector);
    if (!sub) {
      return Response.json(
        { error: "sector_not_found_or_insufficient", sector },
        { status: 404 },
      );
    }
    return Response.json(sub, {
      headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
    });
  }
  const m = await getCorrelationMatrix();
  return Response.json(m, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
