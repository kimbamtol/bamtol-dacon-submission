/**
 * Next.js 16 proxy (구 middleware) — 세 가지 역할:
 *
 *  1) `/api/*` rate limit (IP당 60 req / 60s sliding window)
 *  2) 페이지 라우트 SSR 진입 visit log (테스트 기간 — 누가 언제 들어왔는지)
 *  3) 튜터(채팅) 호출 log — `/api/.../chat/stream` 등 LLM 호출 메타만 기록.
 *     request body는 읽지 않음(스트림 소비 시 채팅 라우트가 깨짐). 메타 전용.
 *
 * Proxy는 Next.js 16에서 Node runtime이 default이므로 `node:fs` 사용 가능.
 *
 * Visit log:
 *   - 처음 들어온 사람에게 `bamtol_vid` 쿠키 발급 (1년, httpOnly).
 *   - `?t=nickname` 쿼리가 있으면 `bamtol_tester` 쿠키에 닉네임 저장.
 *     → 다음 진입부터 로그에 nickname 표시. 동일 브라우저에서 한 번만 보내면 됨.
 *   - 로그 위치: `web/.logs/visits-YYYY-MM-DD.log` (KST 기준 날짜별 rotation)
 *   - 한 줄 포맷: `ISO_KST | nick=alice | vid=ab12cd | ip=1.2.3.4 | path=/... | ref=... | ua="..."`
 *   - 초기 HTML 진입 + Link 클릭(RSC nav) 모두 캐치. hover prefetch만 matcher
 *     `missing: [next-router-prefetch, purpose=prefetch]` 로 제외.
 *   - 정적 자산·favicon은 matcher negative-lookahead로 제외.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// ============================================================================
// API rate limit
// ============================================================================
const WINDOW_MS = 60_000;
const MAX_REQ = 60;

type Bucket = {
  /** sliding window — 요청 timestamp 배열, 윈도우 밖은 자동 제거 */
  hits: number[];
};

const buckets = new Map<string, Bucket>();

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

function rateLimitApi(request: NextRequest): NextResponse {
  const ip = clientIp(request);
  const now = Date.now();
  sweepIfNeeded(now);

  let b = buckets.get(ip);
  if (!b) {
    b = { hits: [] };
    buckets.set(ip, b);
  }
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

// ============================================================================
// Visit log
// ============================================================================
const VID_COOKIE = "bamtol_vid";
const NICK_COOKIE = "bamtol_tester";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1년
const LOG_DIR = path.join(process.cwd(), ".logs");

let logDirEnsured = false;
function ensureLogDir(): void {
  if (logDirEnsured) return;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    logDirEnsured = true;
  } catch {
    // private FS etc. — silent
  }
}

function kstDate(now: Date = new Date()): Date {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000);
}

function todayKstStr(): string {
  return kstDate().toISOString().slice(0, 10);
}

function nowKstIso(): string {
  return kstDate().toISOString().replace("Z", "+09:00");
}

function sanitizeNickname(raw: string): string {
  // 영숫자 + 한글 + dash/underscore, 최대 32자
  return raw.replace(/[^\w\-가-힣]/g, "").slice(0, 32);
}

function escapeLogValue(v: string): string {
  return v.replace(/[\r\n|]/g, " ").slice(0, 500);
}

function appendVisitLog(line: string): void {
  ensureLogDir();
  const file = path.join(LOG_DIR, `visits-${todayKstStr()}.log`);
  fs.appendFile(file, line + "\n", () => {
    // best-effort; 로그 실패가 응답을 막아선 안됨
  });
}

/**
 * 봇·자동화 도구 판별 — true면 트래픽은 그대로 통과시키되 로그·쿠키 발급 스킵.
 * 차단(403)이 아닌 "조용히 무시"가 목적: 진짜 사람만 로그에 남기기 위함.
 */
function isBotOrTool(ua: string, pathname: string): boolean {
  // UA 비어있거나 비정상적으로 짧음
  if (!ua || ua.length < 10) return true;

  // CLI 도구·라이브러리 (UA 시작 부분 매칭)
  if (
    /^(curl|Wget|HTTPie|python-requests|Python-urllib|axios|Go-http-client|node-fetch|libwww|Java\/|okhttp|Apache-HttpClient)/i.test(
      ua,
    )
  ) {
    return true;
  }

  // 자가 식별 봇·크롤러·스크래퍼·링크 미리보기 fetcher
  if (
    /(bot|crawler|spider|scrape|pingdom|uptime|monitor|headless|facebookexternalhit|WhatsApp|Telegram|Slackbot|Discordbot)/i.test(
      ua,
    )
  ) {
    return true;
  }

  // UA 위조 패턴: Chrome 표기가 있는데 AppleWebKit이 없음
  // (정상 Chrome UA는 반드시 AppleWebKit/ 토큰 포함. 중국 스팸 봇 패턴.)
  if (/Chrome\//.test(ua) && !/AppleWebKit\//.test(ua)) {
    return true;
  }

  // 취약점·웹쉘 스캐너 경로
  if (
    /(^\/Alvin|^\/officialsite|^\/\.env|^\/wp-|^\/phpmyadmin|^\/admin\.php|^\/\.git|^\/xmlrpc\.php)/i.test(
      pathname,
    )
  ) {
    return true;
  }

  return false;
}

function handleVisit(request: NextRequest): NextResponse {
  const url = request.nextUrl;
  const ua = request.headers.get("user-agent") ?? "";

  // 봇·도구·스캐너 → 응답은 정상으로 통과, 로그·쿠키만 스킵
  if (isBotOrTool(ua, url.pathname)) {
    return NextResponse.next();
  }

  const tParam = url.searchParams.get("t");

  let vid = request.cookies.get(VID_COOKIE)?.value;
  let nick = request.cookies.get(NICK_COOKIE)?.value;

  const response = NextResponse.next();

  if (!vid) {
    vid = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    response.cookies.set({
      name: VID_COOKIE,
      value: vid,
      maxAge: COOKIE_MAX_AGE,
      path: "/",
      sameSite: "lax",
      httpOnly: true,
    });
  }

  if (tParam) {
    const clean = sanitizeNickname(tParam);
    if (clean) {
      nick = clean;
      response.cookies.set({
        name: NICK_COOKIE,
        value: clean,
        maxAge: COOKIE_MAX_AGE,
        path: "/",
        sameSite: "lax",
        httpOnly: true,
      });
    }
  }

  const ip = clientIp(request);
  const referer = request.headers.get("referer") ?? "";
  const line = [
    nowKstIso(),
    `nick=${escapeLogValue(nick ?? "-")}`,
    `vid=${escapeLogValue(vid)}`,
    `ip=${escapeLogValue(ip)}`,
    `path=${escapeLogValue(url.pathname + url.search)}`,
    `ref=${escapeLogValue(referer)}`,
    `ua="${escapeLogValue(ua)}"`,
  ].join(" | ");
  appendVisitLog(line);

  return response;
}

// ============================================================================
// Tutor (chat) usage log — LLM 튜터 호출 메타만 기록 (테스트 기간)
// ============================================================================
//   - 대상: POST `/api/*/chat/stream`, `/api/chat`, `/api/answer/stream`
//   - body는 절대 읽지 않음 → 질문 텍스트는 안 남음 (방법 A: 메타 전용)
//   - 로그 위치: `web/.logs/tutor-YYYY-MM-DD.log`
//   - 한 줄: `ISO_KST | nick=X | vid=X | ip=X | tutor=market | path=/... | ua="..."`
//   - vid 쿠키로 visit log와 동일 방문자 연결 가능
const TUTOR_PATH_RE = /\/chat(\/stream)?$|\/answer\/stream$/;

/** `/api/market/chat/stream` → "market", `/api/stock/086520/chat/stream` → "stock" */
function tutorPageLabel(pathname: string): string {
  const m = pathname.match(/^\/api\/([^/]+)/);
  return m ? m[1] : "chat";
}

function appendTutorLog(line: string): void {
  ensureLogDir();
  const file = path.join(LOG_DIR, `tutor-${todayKstStr()}.log`);
  fs.appendFile(file, line + "\n", () => {
    // best-effort; 로그 실패가 응답을 막아선 안됨
  });
}

/** 튜터 호출이면 메타 한 줄 기록. body 미접근 → 채팅 스트림에 영향 없음. */
function logTutorCall(request: NextRequest): void {
  if (request.method !== "POST") return;
  const pathname = request.nextUrl.pathname;
  if (!TUTOR_PATH_RE.test(pathname)) return;

  const ua = request.headers.get("user-agent") ?? "";
  if (isBotOrTool(ua, pathname)) return;

  const nick = request.cookies.get(NICK_COOKIE)?.value ?? "-";
  const vid = request.cookies.get(VID_COOKIE)?.value ?? "-";
  const line = [
    nowKstIso(),
    `nick=${escapeLogValue(nick)}`,
    `vid=${escapeLogValue(vid)}`,
    `ip=${escapeLogValue(clientIp(request))}`,
    `tutor=${escapeLogValue(tutorPageLabel(pathname))}`,
    `path=${escapeLogValue(pathname)}`,
    `ua="${escapeLogValue(ua)}"`,
  ].join(" | ");
  appendTutorLog(line);
}

// ============================================================================
// Proxy entry
// ============================================================================
export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/api/")) {
    logTutorCall(request);
    return rateLimitApi(request);
  }
  return handleVisit(request);
}

export const config = {
  matcher: [
    // 1) API rate limit
    "/api/:path*",
    // 2) 페이지 라우트 visit log — 초기 HTML 진입 + Link 클릭 RSC navigation 모두 캐치.
    //    hover prefetch만 missing 필터로 제외 (사용자가 실제 클릭한 게 아니므로).
    {
      source:
        "/((?!api|_next/static|_next/image|_next/data|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.[a-z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
