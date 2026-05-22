/**
 * POST /api/strategies/chat/stream — /strategies AI 코파일럿 멀티턴 SSE (ADR-007 Phase A).
 *
 * 요청 body:
 *   {
 *     question: string,
 *     history?: { role, content }[],
 *     presetKey: string,
 *     code?: string
 *   }
 *
 * SSE events:
 *   meta   — { nonce, presetKey, presetName, code?, allowlist }
 *   token  — { text }
 *   done   — { body, action: ParseResult, forbidden, fallback, duration_ms }
 *   error  — { message }
 *
 * 종목 chat과 nonce/sanitize/abort 패턴 동일. action union만 strategy-schema.ts.
 */

import type { NextRequest } from "next/server";
import {
  buildStrategyChatPrompt,
  type StrategyChatContext,
} from "@/lib/actions/strategyChatPrompt";
import { parseStrategyAction } from "@/lib/actions/strategy-schema";
import { makeNonce } from "@/lib/actions/stockChatPrompt";
import { findByCode, UNIVERSE } from "@/lib/routing/universe";
import {
  getRankingSorted,
  getStrategyDetail,
  getStrategyTable,
  getSummary,
} from "@/lib/backtest/results";
import { isOk } from "@/lib/backtest/types";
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
    presetKey?: unknown;
    code?: unknown;
    customStrategies?: unknown;
    customSlotsRemaining?: unknown;
  };

  // 클라이언트가 전달한 커스텀 전략 list (id+name+key) — 신뢰하되 schema 검증.
  const customStrategies = Array.isArray(b.customStrategies)
    ? b.customStrategies
        .filter(
          (x: unknown): x is { id: string; name: string; key: string } =>
            !!x &&
            typeof x === "object" &&
            typeof (x as { id?: unknown }).id === "string" &&
            typeof (x as { name?: unknown }).name === "string" &&
            typeof (x as { key?: unknown }).key === "string",
        )
        .slice(0, 3)
    : [];
  const customSlotsRemaining =
    typeof b.customSlotsRemaining === "number" &&
    Number.isFinite(b.customSlotsRemaining)
      ? Math.max(0, Math.min(3, Math.floor(b.customSlotsRemaining)))
      : 3 - customStrategies.length;

  const question = typeof b.question === "string" ? b.question.trim() : "";
  if (!question) return jsonError(400, "question_required");
  if (question.length > MAX_QUESTION_LEN) return jsonError(400, "question_too_long");

  const summary = getSummary();
  const presetKeys = summary.presets.map((p) => p.key);
  const universeCodes = UNIVERSE.map((u) => u.code);

  const presetKey =
    typeof b.presetKey === "string" && presetKeys.includes(b.presetKey)
      ? b.presetKey
      : (getRankingSorted("avg_sharpe")[0]?.key ?? presetKeys[0]);
  if (!presetKey) return jsonError(500, "no_preset_available");

  const preset = summary.presets.find((p) => p.key === presetKey);
  const ranking = summary.ranking[presetKey];
  if (!preset || !ranking) return jsonError(500, "preset_meta_missing");

  const codeRaw = typeof b.code === "string" ? b.code : undefined;
  const code = codeRaw && universeCodes.includes(codeRaw) ? codeRaw : undefined;
  const codeMeta = code ? findByCode(code) : null;

  // 선택된 종목의 metrics
  let selectedMetrics: StrategyChatContext["selectedMetrics"];
  if (code) {
    const detail = getStrategyDetail(presetKey, code);
    if (detail && isOk(detail)) {
      selectedMetrics = {
        sharpe: detail.metrics.sharpe_ratio,
        return: detail.metrics.total_return,
        mdd: detail.metrics.max_drawdown,
        win_rate: detail.metrics.win_rate,
        alpha: detail.alpha,
      };
    }
  }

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

  const ctx: StrategyChatContext = {
    presetKey,
    presetName: preset.name,
    presetDescription: preset.description,
    selectedCode: code,
    selectedName: codeMeta?.name,
    selectedSector: codeMeta?.sector,
    selectedMetrics,
    rankingMetrics: ranking,
    generatedAt: summary.generated_at,
  };

  const nonce = makeNonce();
  const prompt = buildStrategyChatPrompt({
    ctx,
    history,
    question,
    nonce,
    presetKeys,
    codes: universeCodes,
    customStrategies: customStrategies.map((c) => ({ id: c.id, name: c.name })),
    customSlotsRemaining,
  });

  const abortCtrl = new AbortController();
  request.signal.addEventListener("abort", () => abortCtrl.abort(), { once: true });

  const t0 = Date.now();

  // table 미리 로드 (allowlist 강화 — 현재 preset의 종목만 등 추가 정책 향후)
  // 현재는 universe 50 전체를 codes allowlist로 사용 (사용자가 다른 preset로 이동도 가능).
  const _table = getStrategyTable(presetKey);
  void _table;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(
        sse("meta", {
          nonce,
          presetKey,
          presetName: preset.name,
          code,
          codeName: codeMeta?.name ?? null,
          presetCount: summary.preset_count,
          universeCount: summary.universe_count,
          generatedAt: summary.generated_at,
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
      const parsed = parseStrategyAction(acc, nonce, {
        presetKeys,
        codes: universeCodes,
        currentPresetKey: presetKey,
        currentCode: code,
        customStrategies,
        customSlotsRemaining,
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
