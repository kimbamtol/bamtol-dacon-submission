/**
 * A9 합성 오케스트레이터 — RoutingResult + tool_results를 받아 SSE 토큰을 흘리고
 * 마지막에 메타(citations, forbidden, triggers)를 emit한다.
 *
 * 사용 패턴:
 *   for await (const ev of synthesizeA9(args)) { ... }
 *
 * 이벤트 종류:
 *   - { kind: "meta", triggers, intent } — 시작 직후 1회
 *   - { kind: "token", text } — 다수 (스트리밍)
 *   - { kind: "done", body, citations, citation_issues, forbidden, fallback } — 종료 직전 1회
 *   - { kind: "error", message } — 실패 시 1회
 *
 * Ollama down / 타임아웃 시:
 *   - "⚠ AI 해설을 생성할 수 없습니다 — Ollama 미가동" placeholder 본문 emit + 강한 면책 추가 + fallback=true
 */

import type { RoutingResult } from "../routing/types";
import type { InsightTrigger } from "./disclaimers";
import type { CitationResult } from "./citations";
import type { ForbiddenMatch } from "./forbiddenPatterns";
import { computeInsightTriggers } from "./disclaimers";
import { extractCitations } from "./citations";
import { findForbidden } from "./forbiddenPatterns";
import { buildA9Prompt } from "./promptBuilder";
import { streamChat, type StreamChatConfig } from "./streamChat";

const PLACEHOLDER_BODY = [
  "**⚠ AI 해설을 생성할 수 없습니다 — Ollama 미가동**",
  "",
  "Gemma 4 LLM 서비스에 연결할 수 없어 자동 본문 합성이 중단되었습니다.",
  "아래 위젯의 수치·차트는 정상 계산되었으니 직접 참조해 주세요.",
  "",
  "복구 시도 후에도 동일하면 운영자에게 문의하세요 (헬스체크: /api/health).",
].join("\n");

export type SynthEvent =
  | { kind: "meta"; intent: string; triggers: InsightTrigger[] }
  | { kind: "token"; text: string }
  | {
      kind: "done";
      body: string;
      citations: string[];
      citation_issues: CitationResult["issues"];
      forbidden: ForbiddenMatch[];
      validation_warnings: string[];
      fallback: boolean;
      duration_ms: number;
      llm_retries: number;
    }
  | { kind: "error"; message: string };

export type SynthesizeArgs = {
  question: string;
  result: RoutingResult;
  tool_results: Record<string, unknown>;
  config?: StreamChatConfig;
  signal?: AbortSignal;
};

/**
 * A9 합성. AsyncGenerator로 SSE 이벤트를 흘린다.
 *
 * 호출자는 fetch streaming 또는 ReadableStream 으로 client에 forward.
 */
export async function* synthesizeA9(
  args: SynthesizeArgs,
): AsyncGenerator<SynthEvent, void, unknown> {
  const t0 = Date.now();
  const triggers = computeInsightTriggers(args.result, args.tool_results);
  yield { kind: "meta", intent: args.result.intent, triggers };

  const prompt = buildA9Prompt({
    question: args.question,
    result: args.result,
    tool_results: args.tool_results,
    triggers,
  });

  let body = "";
  let fallback = false;
  let errorMessage: string | null = null;

  try {
    const iter = streamChat({
      system: prompt.system,
      user: prompt.user,
      signal: args.signal,
      config: args.config,
    });
    for await (const token of iter) {
      body += token;
      yield { kind: "token", text: token };
    }
  } catch (e) {
    errorMessage = e instanceof Error ? e.message : "stream_error";
  }

  if (body.trim().length === 0) {
    fallback = true;
    body = PLACEHOLDER_BODY;
    yield { kind: "token", text: body };
  }

  // 본문 검증 — INSIGHT §8.2 / §4.2.
  // 시연 정책(라이브 SSE 차별화 4축): 토큰은 스트리밍 그대로 두고, 검증 실패 시 done에서
  // 강제 면책 트리거(T-Audit)와 함께 알림 — 클라이언트가 경고 배너로 표시한다.
  // 재생성 라운드는 시연 응답성(10초+ 추가)을 해치므로 fallback 또는 사용자에게 위임.
  const citationResult = extractCitations(body, args.result.widget_plan);
  const forbidden = findForbidden(body);

  const validation_warnings: string[] = [];
  if (forbidden.length > 0) {
    validation_warnings.push("forbidden_expression");
  }
  if (citationResult.issues.length > 0) {
    validation_warnings.push("citation_issue");
  }
  // C1 — 본문 단언 인용 부착률 ≥80%
  if (citationResult.count_assertions >= 2) {
    const ratio =
      citationResult.count_cited_assertions / citationResult.count_assertions;
    if (ratio < 0.8) validation_warnings.push("low_citation_rate");
  }

  const duration_ms = Date.now() - t0;

  yield {
    kind: "done",
    body,
    citations: citationResult.citations,
    citation_issues: citationResult.issues,
    forbidden,
    validation_warnings,
    fallback,
    duration_ms,
    llm_retries: 0,
  };

  if (errorMessage && !fallback) {
    // body는 있지만 stream 중간에 끊긴 경우 — error 이벤트 추가 (info 수준)
    yield { kind: "error", message: errorMessage };
  }
}

export const __test = { PLACEHOLDER_BODY };
