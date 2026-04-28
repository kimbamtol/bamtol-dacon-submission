/**
 * POST /api/material/fetch — 외부 URL에서 자료 가져오기 (ADR-006 Phase 5).
 *
 * 요청: { url: string }
 * 응답: Material (lib/material/readability.ts) 또는 { error }
 *
 * 정책:
 *  - https 만 허용 (http, file:, javascript: 등 차단)
 *  - 응답 본문 5MB 상한 (Content-Length 또는 read while)
 *  - 8s timeout (AbortController)
 *  - User-Agent 명시 (시연용)
 *  - HTML / text/plain 둘 다 지원. 그 외 content-type 거부.
 */

import type { NextRequest } from "next/server";
import { lookup as dnsLookup } from "node:dns/promises";
import { lookup as dnsLookupLegacy, type LookupOptions, type LookupAddress } from "node:dns";
import { isIP } from "node:net";
import {
  headTailTruncate,
  normalizeHtml,
  type Material,
} from "@/lib/material/readability";

// undici Agent는 동적 import — Next page data collection 단계에서 호출되지 않도록.
type UndiciAgent = import("undici").Agent;

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

/**
 * SSRF-safe undici dispatcher — connect 시점에서 lookup이 실제 IP를 검증한다.
 * 초기 guardHost(1차)와 본 dispatcher(2차)가 결합돼 DNS rebinding TOCTOU도 차단.
 */
let SAFE_AGENT: UndiciAgent | null = null;
type UndiciFetch = typeof import("undici").fetch;
let UNDICI_FETCH: UndiciFetch | null = null;

/** 위임형 lookup — opts.all 분기 + 사설 IP 차단을 한 함수로. */
function safeLookup(
  hostname: string,
  opts: LookupOptions,
  cb: (
    err: NodeJS.ErrnoException | null,
    address?: string | LookupAddress[],
    family?: number,
  ) => void,
) {
  dnsLookupLegacy(hostname, opts, (err, address, family) => {
    if (err) {
      cb(err);
      return;
    }
    // opts.all → address: LookupAddress[]
    if (Array.isArray(address)) {
      const safe = address.filter((a) => !isPrivateOrLoopback(a.address));
      if (safe.length === 0) {
        cb(
          Object.assign(new Error(`SSRF blocked at connect: ${hostname}`), {
            code: "ESSRF",
          }) as NodeJS.ErrnoException,
        );
        return;
      }
      cb(null, safe);
      return;
    }
    // single
    if (typeof address === "string") {
      if (isPrivateOrLoopback(address)) {
        cb(
          Object.assign(new Error(`SSRF blocked at connect: ${address}`), {
            code: "ESSRF",
          }) as NodeJS.ErrnoException,
        );
        return;
      }
      cb(null, address, family);
      return;
    }
    cb(new Error("dns_lookup_unexpected"));
  });
}

async function getSafeAgentAndFetch(): Promise<{ agent: UndiciAgent; fetch: UndiciFetch }> {
  if (SAFE_AGENT && UNDICI_FETCH) return { agent: SAFE_AGENT, fetch: UNDICI_FETCH };
  const undici = await import("undici");
  if (!SAFE_AGENT) {
    SAFE_AGENT = new undici.Agent({
      connect: {
        // undici v7: lookup signature는 dns.lookup과 동일 (legacy callback form).
        lookup: safeLookup as never,
      },
    });
  }
  UNDICI_FETCH = undici.fetch;
  return { agent: SAFE_AGENT, fetch: UNDICI_FETCH };
}

function jsonError(status: number, error: string, detail?: string): Response {
  return new Response(JSON.stringify({ error, detail }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * SSRF 가드 — 호스트가 사설/loopback/link-local IP 또는 그런 호스트로 resolve되면 거절.
 * 공격 시나리오: https://10.0.0.1/ 직접 호출, 또는 attacker.example.com 이 10.0.0.1로 A 레코드.
 */
async function guardHost(host: string): Promise<{ error?: string; detail?: string }> {
  // URL.hostname은 IPv6 리터럴을 [fe80::1] 처럼 대괄호 포함 — strip
  const lower = host.trim().toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
  if (!lower) return { error: "invalid_host" };
  if (lower === "localhost" || lower === "ip6-localhost" || lower === "ip6-loopback") {
    return { error: "blocked_host", detail: "loopback" };
  }
  if (lower.endsWith(".localhost") || lower.endsWith(".local")) {
    return { error: "blocked_host", detail: "mdns/loopback" };
  }
  // IP literal 체크
  const ipKind = isIP(lower);
  const candidates: string[] = [];
  if (ipKind === 4 || ipKind === 6) {
    candidates.push(lower);
  } else {
    try {
      const all = await dnsLookup(lower, { all: true });
      for (const a of all) candidates.push(a.address);
    } catch {
      return { error: "dns_failed" };
    }
  }
  for (const ip of candidates) {
    if (isPrivateOrLoopback(ip)) {
      return { error: "blocked_host", detail: ip };
    }
  }
  return {};
}

function isPrivateOrLoopback(ip: string): boolean {
  // IPv4
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 127) return true; // loopback 127/8
    if (a === 10) return true; // 10/8
    if (a === 192 && b === 168) return true; // 192.168/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16-31/12
    if (a === 169 && b === 254) return true; // link-local 169.254/16
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  // IPv6 — 간단 체크
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA fc00::/7
  // link-local fe80::/10 — 상위 10비트가 1111111010
  const firstGroup = parseInt(lower.split(":")[0] ?? "0", 16);
  if (Number.isFinite(firstGroup) && (firstGroup & 0xffc0) === 0xfe80) return true;
  if (lower.startsWith("ff")) return true; // multicast ff00::/8
  if (lower.startsWith("::ffff:")) {
    // IPv4-mapped IPv6 — 매핑된 v4도 검사
    const mapped = lower.slice(7);
    return isPrivateOrLoopback(mapped);
  }
  return false;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "invalid_json");
  }
  const url = (body as { url?: unknown })?.url;
  if (typeof url !== "string" || !url) {
    return jsonError(400, "url_required");
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return jsonError(400, "invalid_url");
  }
  if (parsed.protocol !== "https:") {
    return jsonError(400, "https_only");
  }
  const guard = await guardHost(parsed.hostname);
  if (guard.error) return jsonError(400, guard.error, guard.detail);

  // 수동 redirect — SSRF 방어를 위해 hop마다 호스트 재검증.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const { agent, fetch: undiciFetch } = await getSafeAgentAndFetch();
    let target = parsed.toString();
    let res: Awaited<ReturnType<typeof undiciFetch>> | null = null;
    let hops = 0;
    while (true) {
      res = await undiciFetch(target, {
        method: "GET",
        headers: {
          "User-Agent": "DaconStockBot/1.0 (+https://bamtol.dev)",
          Accept: "text/html,text/plain;q=0.9,*/*;q=0.5",
        },
        signal: ctrl.signal,
        redirect: "manual",
        dispatcher: agent,
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) break;
        if (++hops > MAX_REDIRECTS) {
          return jsonError(508, "too_many_redirects");
        }
        let nextUrl: URL;
        try {
          nextUrl = new URL(loc, target);
        } catch {
          return jsonError(400, "invalid_redirect");
        }
        if (nextUrl.protocol !== "https:") {
          return jsonError(400, "https_only", `redirect to ${nextUrl.protocol}`);
        }
        const g2 = await guardHost(nextUrl.hostname);
        if (g2.error) return jsonError(400, g2.error, `redirect: ${g2.detail ?? ""}`);
        target = nextUrl.toString();
        continue;
      }
      break;
    }
    if (!res) {
      return jsonError(502, "upstream_error", "no response");
    }
    if (!res.ok) {
      return jsonError(502, "upstream_error", `HTTP ${res.status}`);
    }
    const ctype = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!ctype.includes("text/html") && !ctype.includes("text/plain") && !ctype.includes("application/xhtml")) {
      return jsonError(415, "unsupported_content_type", ctype);
    }
    const contentLength = Number(res.headers.get("content-length") ?? "");
    if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
      return jsonError(413, "too_large", `${contentLength} > ${MAX_BYTES}`);
    }

    // 스트리밍하면서 누적 — Content-Length 누락 케이스 방어
    if (!res.body) return jsonError(502, "empty_body");
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let received = 0;
    let html = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        return jsonError(413, "too_large", `${received} > ${MAX_BYTES}`);
      }
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();

    const finalUrl = target;
    let material: Material;
    if (ctype.includes("text/html") || ctype.includes("application/xhtml")) {
      material = normalizeHtml(html, finalUrl);
    } else {
      const cleaned = html
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      const trunc = headTailTruncate(cleaned);
      material = {
        source: "url",
        url: finalUrl,
        text: trunc.text,
        originalLength: cleaned.length,
        truncated: trunc.truncated,
        fetchedAt: new Date().toISOString(),
      };
    }

    return Response.json(material, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      return jsonError(504, "timeout");
    }
    return jsonError(502, "fetch_error", e instanceof Error ? e.message : "unknown");
  } finally {
    clearTimeout(timer);
  }
}
