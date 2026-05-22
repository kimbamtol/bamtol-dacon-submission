/**
 * POST /api/market/chat/stream — /market 시장 큐레이션 SSE (R3 Phase 3a).
 *
 * body: { question, history?, hotCode?, date? }
 * 이벤트: meta / token / done / error
 */

import type { NextRequest } from "next/server";
import {
  buildMarketChatPrompt,
  type MarketChatContext,
} from "@/lib/actions/marketChatPrompt";
import { parseMarketAction } from "@/lib/actions/market-schema";
import { makeNonce } from "@/lib/actions/stockChatPrompt";
import { findByCode, UNIVERSE } from "@/lib/routing/universe";
import { fetchAllDailyQuotes } from "@/lib/data/db";
import { getIndices } from "@/lib/data/indices";
import { getAllMarketsQuotes } from "@/lib/data/quotes-by-market";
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

async function buildMarketContext(hotCode?: string): Promise<MarketChatContext> {
  let date = new Date().toISOString().slice(0, 10);
  let stats: MarketChatContext["marketStats"];
  let hotName: string | undefined;
  let hotChangePct: number | undefined;
  let indices: MarketChatContext["indices"];

  // 5개 거시 지수 — 미국·코인 거시 질문 답변용 (#18). 실패 시 ctx에서 누락하면
  // prompt가 "indices 없으면 거시 답변 시도하지 말고 4탭 안내만" 룰로 폴백.
  try {
    const list = await getIndices();
    indices = list.map((ix) => ({
      code: ix.code,
      name: ix.name,
      market: ix.market,
      value: ix.value,
      changePct: ix.changePct,
    }));
  } catch {
    // ignore — indices 없는 채로 prompt 진입
  }

  try {
    const map = await fetchAllDailyQuotes();
    if (map.size > 0) {
      let up = 0;
      let down = 0;
      let pctSum = 0;
      let topG: { code: string; name: string; pct: number } | null = null;
      let topL: { code: string; name: string; pct: number } | null = null;
      let latest: Date | null = null;
      for (const e of UNIVERSE) {
        const q = map.get(e.code);
        if (!q) continue;
        const change = q.last.close - q.prev.close;
        const pct = q.prev.close ? (change / q.prev.close) * 100 : 0;
        if (change > 0) up++;
        else if (change < 0) down++;
        pctSum += pct;
        if (!topG || pct > topG.pct) topG = { code: e.code, name: e.name, pct };
        if (!topL || pct < topL.pct) topL = { code: e.code, name: e.name, pct };
        if (!latest || q.last.timestamp > latest) latest = q.last.timestamp;
        if (hotCode === e.code) {
          hotName = e.name;
          hotChangePct = pct;
        }
      }
      const total = up + down || 1;
      stats = {
        upCount: up,
        downCount: down,
        avgChangePct: pctSum / total,
        topGainerCode: topG?.code ?? "",
        topGainerName: topG?.name ?? "",
        topLoserCode: topL?.code ?? "",
        topLoserName: topL?.name ?? "",
      };
      if (latest) date = latest.toISOString().slice(0, 10);
      // hotCode 미지정 시 절댓값 톱
      if (!hotCode && stats) {
        const candidate =
          Math.abs(topG?.pct ?? 0) >= Math.abs(topL?.pct ?? 0) ? topG : topL;
        if (candidate) {
          hotCode = candidate.code;
          hotName = candidate.name;
          hotChangePct = candidate.pct;
        }
      }
    }
  } catch {
    // ignore
  }
  return { hotCode, hotName, hotChangePct, marketStats: stats, indices, date };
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
    hotCode?: unknown;
  };

  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return jsonError(400, "question_required");
  if (question.length > MAX_QUESTION_LEN) return jsonError(400, "question_too_long");

  // 표시 universe — KR 50 + US + Crypto 통합. recommend_stock/goto_stock validation에 사용 (#22).
  // KR universe만 50종목 fixture 보장이라 항상 포함, 나머지는 DB getAllMarketsQuotes 결과.
  const krCodes = UNIVERSE.map((u) => u.code);
  let universeCodes: string[] = krCodes;
  try {
    const all = await getAllMarketsQuotes();
    const extra = all
      .map((q) => q.code)
      .filter((c) => !krCodes.includes(c));
    universeCodes = [...krCodes, ...extra];
  } catch {
    // DB fetch 실패 — KR만으로 폴백
  }
  const hotCode =
    typeof b.hotCode === "string" && krCodes.includes(b.hotCode)
      ? b.hotCode
      : undefined;

  const ctx = await buildMarketContext(hotCode);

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
  const prompt = buildMarketChatPrompt({ ctx, history, question, nonce });

  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), { once: true });
  const t0 = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(
        sse("meta", {
          nonce,
          hotCode: ctx.hotCode,
          hotName: ctx.hotName,
          date: ctx.date,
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

      const forbidden = findForbidden(acc);
      // #24: 서버측 # sentinel 검증
      const sentinelOk = question.startsWith("#") || acc.includes(`<<<ACTION:${nonce}>>>`);
      const parsed = parseMarketAction(acc, nonce, universeCodes, {
        currentHotCode: ctx.hotCode,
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

// findByCode export 사용 — type narrowing 안정.
void findByCode;
