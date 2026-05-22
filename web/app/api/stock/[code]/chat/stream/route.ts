/**
 * POST /api/stock/[code]/chat/stream — 종목 컨텍스트 멀티턴 SSE.
 *
 * 요청 body:
 *   {
 *     question: string,
 *     history?: { role: "user"|"assistant"; content: string }[],
 *     timeframe: "5m"|"30m"|"1h"|"1D"|"1W"|"1MO",
 *     activeIndicators?: IndicatorId[]
 *   }
 *
 * SSE events:
 *   meta   — { nonce, code, name, sector, timeframe, activeIndicators }
 *   token  — { text }
 *   done   — { body, action: ParseResult, forbidden, fallback, duration_ms }
 *   error  — { message }
 *
 * Ollama down/타임아웃: placeholder fallback. abort 시 fetch 체인 취소.
 */

import type { NextRequest } from "next/server";
import { findByCode } from "@/lib/routing/universe";
import { fetchOhlcvByCode } from "@/lib/data/db";
import { lookupStockMeta, type Currency } from "@/lib/data/stock-meta";
import { buildStockChatPrompt, makeNonce } from "@/lib/actions/stockChatPrompt";
import { parseAction, TIMEFRAMES, type Timeframe } from "@/lib/actions/schema";
import {
  INDICATOR_REGISTRY,
  isIndicatorId,
  type IndicatorId,
} from "@/lib/indicators/registry";
import { streamChatMessages } from "@/lib/llm/streamChatMessages";
import { findForbidden } from "@/lib/llm/forbiddenPatterns";
import type { Material } from "@/lib/material/readability";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_QUESTION_LEN = 600;
const MAX_HISTORY = 12;
const MAX_MESSAGE_LEN = 1500;

const encoder = new TextEncoder();
function sse(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const MAX_MATERIAL_TEXT = 4000;

function sanitizeMaterial(raw: unknown): Material | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Partial<Material>;
  if (!(m.source === "paste" || m.source === "url")) return null;
  if (typeof m.text !== "string" || m.text.length === 0) return null;
  const safeText = m.text.length > MAX_MATERIAL_TEXT
    ? m.text.slice(0, MAX_MATERIAL_TEXT - 1) + "…"
    : m.text;
  const out: Material = {
    source: m.source,
    text: safeText,
    originalLength: typeof m.originalLength === "number" ? m.originalLength : safeText.length,
    truncated: m.text.length > MAX_MATERIAL_TEXT || Boolean(m.truncated),
    fetchedAt: typeof m.fetchedAt === "string" ? m.fetchedAt : new Date().toISOString(),
  };
  if (typeof m.title === "string" && m.title.length > 0) {
    out.title = m.title.length > 200 ? m.title.slice(0, 199) + "…" : m.title;
  }
  if (m.source === "url" && typeof m.url === "string" && m.url.length > 0) {
    try {
      const u = new URL(m.url);
      if (u.protocol === "https:") out.url = u.toString();
    } catch {
      // invalid url — drop
    }
  }
  return out;
}

type ResolvedMeta = {
  code: string;
  name: string;
  sector: string;
  market: string;
  currency: Currency;
};

async function resolveMeta(code: string): Promise<ResolvedMeta | null> {
  const kr = findByCode(code);
  if (kr) {
    return {
      code: kr.code,
      name: kr.name,
      sector: kr.sector,
      market: kr.market,
      currency: "KRW",
    };
  }
  const db = await lookupStockMeta(code).catch(() => null);
  if (db) {
    return {
      code: db.code,
      name: db.name,
      sector: db.sector,
      market: db.market,
      currency: db.currency,
    };
  }
  return null;
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/stock/[code]/chat/stream">,
) {
  const { code } = await ctx.params;
  const meta = await resolveMeta(code);
  if (!meta) return jsonError(404, "unknown_code");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "invalid_json");
  }
  if (!body || typeof body !== "object") return jsonError(400, "invalid_body");

  const b = body as {
    question?: unknown;
    history?: unknown;
    timeframe?: unknown;
    activeIndicators?: unknown;
    material?: unknown;
  };

  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return jsonError(400, "question_required");
  if (question.length > MAX_QUESTION_LEN) return jsonError(400, "question_too_long");

  const timeframe: Timeframe =
    typeof b.timeframe === "string" && (TIMEFRAMES as readonly string[]).includes(b.timeframe)
      ? (b.timeframe as Timeframe)
      : "1D";

  const activeIndicators: IndicatorId[] = Array.isArray(b.activeIndicators)
    ? b.activeIndicators
        .filter((x): x is string => typeof x === "string")
        .filter(isIndicatorId)
    : [];

  const history: { role: "user" | "assistant"; content: string }[] = Array.isArray(b.history)
    ? b.history
        .filter(
          (m: unknown): m is { role: string; content: string } =>
            !!m &&
            typeof m === "object" &&
            typeof (m as { role?: unknown }).role === "string" &&
            typeof (m as { content?: unknown }).content === "string",
        )
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-MAX_HISTORY)
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content:
            m.content.length > MAX_MESSAGE_LEN
              ? m.content.slice(0, MAX_MESSAGE_LEN - 1) + "…"
              : m.content,
        }))
    : [];

  const material: Material | null = sanitizeMaterial(b.material);

  // 최근 종가 — DB 1D 2봉 (실패해도 채팅은 진행)
  let lastClose: number | undefined;
  let changePct: number | undefined;
  try {
    const rows = await fetchOhlcvByCode(meta.code, "1D", { limit: 2 });
    if (rows.length >= 2) {
      lastClose = rows[1].close;
      changePct = ((rows[1].close - rows[0].close) / rows[0].close) * 100;
    }
  } catch {
    // ignore
  }

  const nonce = makeNonce();
  const prompt = buildStockChatPrompt({
    ctx: {
      code: meta.code,
      name: meta.name,
      sector: meta.sector,
      market: meta.market,
      currency: meta.currency,
      timeframe,
      activeIndicators,
      lastClose,
      changePct,
    },
    history,
    question,
    nonce,
    material,
  });

  // abort 체인
  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), { once: true });

  const t0 = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(
        sse("meta", {
          nonce,
          code: meta.code,
          name: meta.name,
          sector: meta.sector,
          timeframe,
          activeIndicators,
          indicatorAllowlist: Object.keys(INDICATOR_REGISTRY),
          material: material
            ? {
                source: material.source,
                url: material.url,
                title: material.title,
                originalLength: material.originalLength,
                truncated: material.truncated,
              }
            : null,
        }),
      );

      let acc = "";
      let fallback = false;
      try {
        for await (const chunk of streamChatMessages({
          system: prompt.system,
          messages: prompt.messages,
          signal: abortCtrl.signal,
        })) {
          if (abortCtrl.signal.aborted) break;
          acc += chunk;
          controller.enqueue(sse("token", { text: chunk }));
        }
      } catch (e) {
        fallback = true;
        const placeholder =
          "AI 해설 일시 불가 — Ollama 응답 실패. 잠시 후 다시 시도해 주세요.";
        if (!abortCtrl.signal.aborted) {
          acc = placeholder;
          controller.enqueue(sse("token", { text: placeholder }));
          controller.enqueue(
            sse("error", {
              message: e instanceof Error ? e.message : "llm_error",
            }),
          );
        }
      }

      // 검증 — forbidden + action parse
      const forbidden = findForbidden(acc);
      // #24: 서버측 # sentinel 검증
      const sentinelOk = question.startsWith("#") || acc.includes(`<<<ACTION:${nonce}>>>`);
      const parsed = parseAction(acc, nonce);
      const actionResult = sentinelOk ? parsed : ({ ok: false, error: "no_marker" } as const);

      controller.enqueue(
        sse("done", {
          body: acc,
          action: actionResult,
          forbidden,
          fallback,
          duration_ms: Date.now() - t0,
        }),
      );

      try {
        controller.close();
      } catch {
        // already closed
      }
    },
    cancel() {
      abortCtrl.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    },
  });
}
