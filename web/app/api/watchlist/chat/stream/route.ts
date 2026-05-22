/**
 * POST /api/watchlist/chat/stream — /watchlist 워치리스트 SSE (R3 Phase 3d).
 */

import type { NextRequest } from "next/server";
import { buildWatchlistChatPrompt } from "@/lib/actions/watchlistChatPrompt";
import { parseWatchlistAction } from "@/lib/actions/watchlist-schema";
import { makeNonce } from "@/lib/actions/stockChatPrompt";
import { findByCode, UNIVERSE } from "@/lib/routing/universe";
import { fetchAllDailyQuotes } from "@/lib/data/db";
import { findForbidden } from "@/lib/llm/forbiddenPatterns";
import { streamChatMessages } from "@/lib/llm/streamChatMessages";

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

export async function POST(request: NextRequest) {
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
    watchedCodes?: unknown;
  };

  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return jsonError(400, "question_required");
  if (question.length > MAX_QUESTION_LEN) return jsonError(400, "question_too_long");

  const universeCodes = UNIVERSE.map((u) => u.code);

  const watchedCodes: string[] = Array.isArray(b.watchedCodes)
    ? b.watchedCodes.filter(
        (c: unknown): c is string =>
          typeof c === "string" &&
          /^\d{6}$/.test(c) &&
          universeCodes.includes(c),
      )
    : [];
  const watched = watchedCodes
    .map((c) => {
      const meta = findByCode(c);
      return meta
        ? { code: c, name: meta.name, sector: meta.sector as string }
        : null;
    })
    .filter((x): x is { code: string; name: string; sector: string } => x !== null);

  const history: { role: "user" | "assistant"; content: string }[] = Array.isArray(
    b.history,
  )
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

  // T-B1: 실시간 등락률 주입
  let watchedWithQuotes: { code: string; name: string; sector: string; changePct: number | null }[] = watched.map(w => ({ ...w, changePct: null }));
  try {
    const allQuotes = await fetchAllDailyQuotes();
    watchedWithQuotes = watched.map(w => {
      const q = allQuotes.get(w.code);
      if (q && q.prev.close !== 0) {
        const changePct = ((q.last.close - q.prev.close) / q.prev.close) * 100;
        return { ...w, changePct: Math.round(changePct * 100) / 100 };
      }
      return { ...w, changePct: null };
    });
  } catch {
    // 실패 시 changePct=null 유지
  }

  const nonce = makeNonce();
  const prompt = buildWatchlistChatPrompt({
    ctx: { watched: watchedWithQuotes },
    history,
    question,
    nonce,
  });

  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), { once: true });
  const t0 = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(sse("meta", { nonce, watchedCount: watched.length }));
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
        const placeholder = "AI 해설 일시 불가 — Ollama 응답 실패.";
        if (!abortCtrl.signal.aborted) {
          acc = placeholder;
          controller.enqueue(sse("token", { text: placeholder }));
          controller.enqueue(
            sse("error", { message: e instanceof Error ? e.message : "llm_error" }),
          );
        }
      }
      const forbidden = findForbidden(acc);
      // #24: 서버측 # sentinel 검증
      const sentinelOk = question.startsWith("#") || acc.includes(`<<<ACTION:${nonce}>>>`);
      const parsed = parseWatchlistAction(acc, nonce, universeCodes, {
        currentWatched: watchedCodes,
      });
      const action = sentinelOk ? parsed : ({ ok: false, error: "no_marker" } as const);
      controller.enqueue(
        sse("done", {
          body: acc,
          action,
          forbidden,
          fallback,
          duration_ms: Date.now() - t0,
        }),
      );
      try {
        controller.close();
      } catch {
        // ignore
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
