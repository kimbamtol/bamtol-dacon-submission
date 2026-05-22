/**
 * POST /api/backtesting/chat/stream — /backtesting AI 튜터 멀티턴 SSE.
 */

import type { NextRequest } from "next/server";
import {
  buildBacktestingChatPrompt,
  type BacktestingChatCtx,
} from "@/lib/actions/backtestingChatPrompt";
import { parseBacktestingAction } from "@/lib/actions/backtesting-schema";
import { makeNonce } from "@/lib/actions/stockChatPrompt";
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
    ctx?: unknown;
  };

  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return jsonError(400, "question_required");
  if (question.length > MAX_QUESTION_LEN) return jsonError(400, "question_too_long");

  const ctx = parseCtx(b.ctx);
  if (!ctx) return jsonError(400, "ctx_required");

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
  const prompt = buildBacktestingChatPrompt({ ctx, history, question, nonce });

  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), { once: true });

  const t0 = Date.now();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(
        sse("meta", {
          nonce,
          assetClass: ctx.assetClass,
          code: ctx.code,
          name: ctx.name ?? null,
          strategyId: ctx.strategyId ?? null,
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
      const sentinelOk = question.startsWith("#") || acc.includes(`<<<ACTION:${nonce}>>>`);
      const parsed = parseBacktestingAction(acc, nonce, {
        strategyIds: ctx.strategyIds,
        assetClassIds: ctx.assetClassIds,
        currentStrategyId: ctx.strategyId,
        currentAssetClass: ctx.assetClass,
        currentStart: ctx.startDate,
        currentEnd: ctx.endDate,
        currentCapital: ctx.initialCapital,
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

function parseCtx(input: unknown): BacktestingChatCtx | null {
  if (!isObject(input)) return null;
  const assetClass = stringValue(input.assetClass);
  const code = stringValue(input.code);
  const startDate = stringValue(input.startDate);
  const endDate = stringValue(input.endDate);
  const initialCapital = numberValue(input.initialCapital);
  const currency = stringValue(input.currency);
  if (!assetClass || !code || !startDate || !endDate || !initialCapital || !currency) {
    return null;
  }
  return {
    assetClass,
    code,
    name: stringValue(input.name),
    strategyId: stringValue(input.strategyId),
    strategyName: stringValue(input.strategyName),
    strategyParams: input.strategyParams,
    startDate,
    endDate,
    initialCapital,
    currency,
    strategyIds: stringArray(input.strategyIds),
    assetClassIds: stringArray(input.assetClassIds),
    lastResult: isObject(input.lastResult)
      ? {
          totalReturn: numberValue(input.lastResult.totalReturn),
          baselineReturn: numberValue(input.lastResult.baselineReturn),
          alphaPp: numberValue(input.lastResult.alphaPp),
          finalCapital: numberValue(input.lastResult.finalCapital),
          maxDrawdown: nullableNumber(input.lastResult.maxDrawdown),
          winRate: nullableNumber(input.lastResult.winRate),
          sharpeRatio: nullableNumber(input.lastResult.sharpeRatio),
          totalTrades: numberValue(input.lastResult.totalTrades),
          forceLiquidated:
            typeof input.lastResult.forceLiquidated === "boolean"
              ? input.lastResult.forceLiquidated
              : undefined,
        }
      : null,
    recentTrades: Array.isArray(input.recentTrades)
      ? input.recentTrades
          .filter(isObject)
          .slice(0, 5)
          .map((t) => ({
            date: stringValue(t.date) ?? "",
            side: stringValue(t.side) ?? "",
            quantity: numberValue(t.quantity) ?? 0,
            price: numberValue(t.price) ?? 0,
            commission: numberValue(t.commission),
            tax: numberValue(t.tax),
          }))
      : [],
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function stringValue(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}
function numberValue(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}
function nullableNumber(v: unknown): number | null | undefined {
  if (v === null) return null;
  return numberValue(v);
}
function stringArray(v: unknown): string[] | undefined {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined;
}
