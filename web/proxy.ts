/**
 * Next.js 16 proxy (구 middleware) — IP당 rate limit.
 *
 * 정책:
 *   - 60 req / 60s sliding window per IP
 *   - cloudflared 통한 요청은 `CF-Connecting-IP`에 실제 IP, 그 외엔 X-Forwarded-For 첫 IP, fallback "unknown"
 *   - 매처: API 엔드포인트만 (`/api/*`). 정적 자산은 제한 X
 *   - 단일 인스턴스 메모리 기반 — 재시작 시 카운터 리셋. 이 시연 환경에선 충분
 *
 * 응답: 한도 초과 시 429 + Retry-After 헤더
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const WINDOW_MS = 60_000;
const MAX_REQ = 60;

type Bucket = {
  /** sliding window — 요청 timestamp 배열, 윈도우 밖은 자동 제거 */
  hits: number[];
};

// 인메모리 버킷. 키: ip. 단일 인스턴스 가정 (시연 서버).
const buckets = new Map<string, Bucket>();

// 메모리 누수 방지 — 5분마다 비활성 버킷 GC
let lastSweep = Date.now();
const SWEEP_INTERVAL = 5 * 60_000;

function sweepIfNeeded(now: number) {
  if (now - lastSweep < SWEEP_INTERVAL) return;
  lastSweep = now;
  for (const [ip, b] of buckets) {
    b.hits = b.hits.filter((t) => now - t < WINDOW_MS);
    if (b.hits.length === 0) buckets.delete(ip);
  }
}

function clientIp(req: NextRequest): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  const xri = req.headers.get("x-real-ip");
  if (xri) return xri;
  return "unknown";
}

export function proxy(request: NextRequest) {
  const ip = clientIp(request);
  const now = Date.now();
  sweepIfNeeded(now);

  let b = buckets.get(ip);
  if (!b) {
    b = { hits: [] };
    buckets.set(ip, b);
  }
  // 윈도우 안의 hit만 유지
  b.hits = b.hits.filter((t) => now - t < WINDOW_MS);
  if (b.hits.length >= MAX_REQ) {
    const oldest = b.hits[0];
    const retry = Math.ceil((WINDOW_MS - (now - oldest)) / 1000);
    return new NextResponse(
      JSON.stringify({ error: "rate_limited", retry_after: retry }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(retry),
          "X-RateLimit-Limit": String(MAX_REQ),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  }
  b.hits.push(now);

  const res = NextResponse.next();
  res.headers.set("X-RateLimit-Limit", String(MAX_REQ));
  res.headers.set(
    "X-RateLimit-Remaining",
    String(Math.max(0, MAX_REQ - b.hits.length)),
  );
  return res;
}

export const config = {
  // /api/* 만 — 정적 파일·페이지 라우트는 제한 X
  matcher: ["/api/:path*"],
};
