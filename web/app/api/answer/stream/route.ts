/**
 * POST /api/answer/stream — SSE endpoint.
 *
 * 요청: { question: string }
 * 응답: text/event-stream
 *   event: routing — RoutingResult + tool_results + timings (1회, 합성 시작 전)
 *   event: meta    — { intent, triggers } (synthesizeA9 시작 1회)
 *   event: token   — { text } (다수)
 *   event: done    — { body, citations, citation_issues, forbidden, fallback, duration_ms }
 *   event: error   — { message }
 *
 * routing+execute는 동기로 끝낸 뒤, A9 토큰만 SSE로 흐른다.
 *
 * Ollama down / 타임아웃: synthesizeA9가 placeholder로 graceful degrade.
 */

import { route, toLogLine } from "@/lib/routing/router";
import { executeTools } from "@/lib/orchestrator/execute";
import { synthesizeA9 } from "@/lib/llm/synthesize";

export const dynamic = "force-dynamic";

const MAX_QUESTION_LEN = 200;

const encoder = new TextEncoder();

function sseFormat(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "invalid_json");
  }
  if (!body || typeof body !== "object") return jsonError(400, "invalid_body");
  const question = (body as { question?: unknown }).question;
  if (typeof question !== "string" || question.trim().length === 0) {
    return jsonError(400, "question_required");
  }
  if (question.length > MAX_QUESTION_LEN) {
    return jsonError(400, "question_too_long");
  }

  const t0 = Date.now();
  const result = await route(question);
  const t1 = Date.now();
  const tool_results = executeTools(result);
  const t2 = Date.now();

  console.log(toLogLine(result, t1 - t0));

  // M-1: 클라이언트 abort → Ollama 취소 체인. request.signal과 ReadableStream.cancel 모두 abort 트리거.
  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), {
    once: true,
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // 1) routing payload (한 번)
      controller.enqueue(
        sseFormat("routing", {
          ...result,
          tool_results,
          timings: {
            routing_ms: t1 - t0,
            execute_ms: t2 - t1,
            total_ms: t2 - t0,
          },
        }),
      );

      // 2) A9 합성 SSE — abortCtrl.signal을 전달해 ESC/disconnect에 즉시 반응
      try {
        for await (const ev of synthesizeA9({
          question,
          result,
          tool_results,
          signal: abortCtrl.signal,
        })) {
          if (abortCtrl.signal.aborted) break;
          controller.enqueue(sseFormat(ev.kind, evData(ev)));
        }
      } catch (e) {
        if (!abortCtrl.signal.aborted) {
          controller.enqueue(
            sseFormat("error", {
              message: e instanceof Error ? e.message : "synth_error",
            }),
          );
        }
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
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
      "X-Accel-Buffering": "no", // nginx/cloudflared 버퍼링 비활성
      Connection: "keep-alive",
    },
  });
}

function evData(ev: Record<string, unknown>): unknown {
  // kind는 SSE event 라벨로 빠짐 — payload만 남김
  return Object.fromEntries(
    Object.entries(ev).filter(([key]) => key !== "kind"),
  );
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
