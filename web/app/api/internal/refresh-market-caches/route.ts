/**
 * POST /api/internal/refresh-market-caches
 *
 * Phase 0 ETL timer (kr-daily / us-daily)가 적재 완료 후 ExecStartPost로 호출.
 * 모든 server-side 모듈 캐시(quotes / indices / universe-ohlcv / correlation / anomalies)
 * 를 비워 다음 요청이 fresh DB를 읽도록 한다.
 *
 * 보안:
 *   - INTERNAL_REFRESH_TOKEN env 필수. 미설정 시 모든 요청 503.
 *   - X-Refresh-Token 헤더가 토큰과 정확히 일치해야 함. constant-time 비교.
 *   - GET 미허용. POST만.
 */

import "server-only";
import { timingSafeEqual } from "crypto";
import { invalidateIndicesCache } from "@/lib/data/indices";
import { invalidateQuotesCache } from "@/lib/data/quotes-by-market";
import { invalidateUniverseCache } from "@/lib/market/universe-ohlcv";
import { invalidateCorrelationCache } from "@/lib/market/correlation";
import { invalidateAnomaliesCache } from "@/lib/market/anomalies";

export const dynamic = "force-dynamic";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function refreshAll(): { invalidated: string[] } {
  invalidateIndicesCache();
  invalidateQuotesCache();
  invalidateUniverseCache();
  invalidateCorrelationCache();
  invalidateAnomaliesCache();
  return {
    invalidated: ["indices", "quotes-by-market", "universe-ohlcv", "correlation", "anomalies"],
  };
}

export async function POST(req: Request) {
  const expected = process.env.INTERNAL_REFRESH_TOKEN;
  if (!expected || expected.length < 8) {
    return jsonResponse(503, { error: "refresh-token-not-configured" });
  }
  const got = req.headers.get("x-refresh-token") ?? "";
  if (!constantTimeEqual(got, expected)) {
    return jsonResponse(401, { error: "unauthorized" });
  }
  const result = refreshAll();
  return jsonResponse(200, { ok: true, ...result, at: new Date().toISOString() });
}
