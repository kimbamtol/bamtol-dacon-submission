/**
 * POST /api/explore/chat/stream — /explore 종목 탐색 SSE (R3 Phase 3c).
 */

import type { NextRequest } from "next/server";
import { buildExploreChatPrompt } from "@/lib/actions/exploreChatPrompt";
import { parseExploreAction } from "@/lib/actions/explore-schema";
import { makeNonce } from "@/lib/actions/stockChatPrompt";
import { SECTORS, UNIVERSE, type Sector } from "@/lib/routing/universe";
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

function isSector(v: unknown): v is Sector {
  return typeof v === "string" && (SECTORS as readonly string[]).includes(v);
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
    selectedSector?: unknown;
  };

  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return jsonError(400, "question_required");
  if (question.length > MAX_QUESTION_LEN) return jsonError(400, "question_too_long");

  const selectedSector = isSector(b.selectedSector) ? b.selectedSector : undefined;
  const universeCodes = UNIVERSE.map((u) => u.code);

  // 섹터별 카운트 + filteredCodes
  const sectorCounts: Record<string, number> = {};
  for (const e of UNIVERSE) {
    sectorCounts[e.sector] = (sectorCounts[e.sector] ?? 0) + 1;
  }
  const filteredCodes = selectedSector
    ? UNIVERSE.filter((e) => e.sector === selectedSector).length
    : UNIVERSE.length;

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

  const nonce = makeNonce();
  const prompt = buildExploreChatPrompt({
    ctx: {
      selectedSector,
      totalCodes: UNIVERSE.length,
      filteredCodes,
      sectorCounts,
    },
    history,
    question,
    nonce,
  });

  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), { once: true });
  const t0 = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(sse("meta", { nonce, selectedSector, filteredCodes }));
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
      // #24: 서버측 # sentinel 검증. raw 입력이 #로 시작 안 하면 ACTION 강제 reject
      // — LLM이 prompt 룰 무시하고 마커 emit해도 client에 전달 안 됨.
      const sentinelOk = question.startsWith("#") || acc.includes(`<<<ACTION:${nonce}>>>`);
      const parsed = parseExploreAction(acc, nonce, universeCodes, {
        currentSector: selectedSector,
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
