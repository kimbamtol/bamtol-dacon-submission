/**
 * router — ROUTING.md §1 파이프라인 오케스트레이터.
 *
 * 사용자 질문 → RoutingResult.
 *   Step 1 정규화
 *   Step 2 의도 분류 (LLM-first)
 *   Step 2' 키워드 폴백
 *   Step 3 슬롯 추출 + cardinality 검증
 *   Step 4 도구 호출 계획 + 위젯 계획 + 면책 트리거
 *
 * Step 5+ (도구 실행 / A9 합성 / 렌더링)는 별도 모듈.
 */

import { classifyByKeyword, normalize } from "./keywordFallback";
import { classifyByLlm, type LlmConfig } from "./llmClassifier";
import { buildSlots } from "./slotExtractor";
import { buildToolPlan } from "./toolPlan";
import type { Intent, IntentSource, RoutingResult } from "./types";

export type RouterOptions = {
  llm?: LlmConfig | false; // false → LLM 호출 스킵 (테스트·오프라인)
};

/** ROUTING §2.1 우선순위 — 큰 값일수록 보수적. */
const PRIORITY: Record<Intent, number> = {
  I7: 7,
  I5: 6,
  I4: 5,
  I6: 4,
  I1: 3,
  I2: 2,
  I3: 1,
};
function priority(i: Intent): number {
  return PRIORITY[i];
}

export async function route(
  question: string,
  options: RouterOptions = {},
): Promise<RoutingResult> {
  const normalized = normalize(question);

  // 빈 질문 / 1글자: 분류 시도 X
  if (normalized.length === 0 || normalized.replace(/\s/g, "").length <= 1) {
    return finalizeI7(question, normalized, "rule", 1.0, [
      "질문을 좀 더 구체적으로 입력해주세요.",
    ]);
  }

  let intent: Intent | null = null;
  let intent_source: IntentSource = "keyword";
  let confidence = 1.0;

  // Step 2: LLM (옵션이 false 가 아니면 시도)
  if (options.llm !== false) {
    const llmResult = await classifyByLlm(normalized, options.llm ?? {});
    if (llmResult) {
      intent = llmResult.intent;
      intent_source = "llm";
      confidence = llmResult.confidence;
    }
  }

  // Step 2': 키워드 폴백
  if (intent === null) {
    const kw = classifyByKeyword(normalized);
    intent = kw.intent;
    intent_source = "keyword";
    confidence = kw.is_default_i7 ? 0.0 : 1.0;
  } else if (intent !== "I7") {
    // 보수성 안전망 (ROUTING §0 원칙 1, §2.1):
    // LLM이 분류했더라도 키워드가 더 보수적인 의도(I7/I5)를 명시 매칭하면 escalate.
    // I7(영역 외)·I5(타이밍 면책)는 잘못 누락 시 비용이 크므로 안전망 가동.
    // I7 자체는 이미 가장 보수적이라 escalate 대상 X. I5 → I7 escalate는 가능 (M-4).
    const safetyTargets = new Set<Intent>(["I7", "I5"]);
    const kw = classifyByKeyword(normalized);
    if (
      !kw.is_default_i7 &&
      safetyTargets.has(kw.intent) &&
      priority(kw.intent) > priority(intent)
    ) {
      intent = kw.intent;
      intent_source = "rule";
    }
  }

  // Step 3: 슬롯 추출 + reclassify 적용 (한 번 더 buildSlots로 확정)
  let slotResult = buildSlots(normalized, intent);
  let blocked = false;
  if (slotResult.reclassify === "I7") {
    intent = "I7";
    intent_source = intent_source === "llm" ? "rule" : intent_source;
    slotResult = buildSlots(normalized, "I7");
  } else if (slotResult.reclassify === "I6") {
    intent = "I6";
    intent_source = intent_source === "llm" ? "rule" : intent_source;
    slotResult = buildSlots(normalized, "I6");
    // 재분류 후에도 invalid 면 BLOCK_A9
    if (slotResult.reclassify === "BLOCK_A9") blocked = true;
  } else if (slotResult.reclassify === "I3") {
    intent = "I3";
    intent_source = intent_source === "llm" ? "rule" : intent_source;
    slotResult = buildSlots(normalized, "I3");
  } else if (slotResult.reclassify === "BLOCK_A9") {
    blocked = true;
  }

  // Step 4: 도구·위젯 계획. blocked 면 A9 단독 + clarification notice.
  const plan = blocked
    ? buildToolPlan("I7", slotResult.slots) // I7과 동일 — 도구 호출 X, A9 only.
    : buildToolPlan(intent, slotResult.slots);

  return {
    intent,
    intent_source,
    confidence,
    slots: slotResult.slots,
    tool_calls: plan.tool_calls,
    widget_plan: plan.widget_plan,
    disclaimer_required: plan.disclaimer_required,
    disclaimer_triggers: plan.disclaimer_triggers,
    notices: slotResult.notices,
    question_raw: question,
    question_normalized: normalized,
  };
}

function finalizeI7(
  raw: string,
  normalized: string,
  src: IntentSource,
  confidence: number,
  notices: string[],
): RoutingResult {
  const slots = buildSlots(normalized, "I7").slots;
  const plan = buildToolPlan("I7", slots);
  return {
    intent: "I7",
    intent_source: src,
    confidence,
    slots,
    tool_calls: plan.tool_calls,
    widget_plan: plan.widget_plan,
    disclaimer_required: plan.disclaimer_required,
    disclaimer_triggers: plan.disclaimer_triggers,
    notices,
    question_raw: raw,
    question_normalized: normalized,
  };
}

/** ROUTING §13 1줄 JSON 로그 포맷. */
export function toLogLine(result: RoutingResult, durationMs: number): string {
  return JSON.stringify({
    ts: new Date().toISOString(),
    question: result.question_raw,
    intent: result.intent,
    intent_source: result.intent_source,
    confidence: result.confidence,
    slots: {
      tickers: result.slots.tickers,
      strategies: result.slots.strategies,
      period: result.slots.period,
      metric: result.slots.metric,
      compare_type: result.slots.compare_type,
    },
    tool_call_dag: groupByDepth(result.tool_calls),
    widget_plan: result.widget_plan.map((w) => w.widget_id),
    disclaimer_triggers: result.disclaimer_triggers,
    duration_ms: durationMs,
  });
}

/**
 * depends_on 위상정렬 → 같은 depth끼리 group.
 *
 * 사이클 또는 missing dependency 발생 시 (정상 toolPlan에서는 발생 안 해야 함)
 * 마지막 그룹에 `__cycle:<id>,<id>` 형태로 미해결 노드를 명시 — silent drop 금지.
 * ROUTING §6.2 DAG 깊이 ≤ 3 + §13 위상정렬 contract 보장 위반을 가시화한다.
 */
function groupByDepth(
  calls: ReadonlyArray<{ call_id: string; depends_on: string[] }>,
): string[][] {
  const depth = new Map<string, number>();
  const remaining = new Map(calls.map((c) => [c.call_id, c.depends_on]));
  while (remaining.size > 0) {
    let progressed = false;
    for (const [id, deps] of remaining) {
      if (deps.every((d) => depth.has(d))) {
        const d =
          deps.length === 0 ? 0 : Math.max(...deps.map((x) => depth.get(x)!)) + 1;
        depth.set(id, d);
        remaining.delete(id);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  const out: string[][] = [];
  for (const [id, d] of depth) {
    if (!out[d]) out[d] = [];
    out[d].push(id);
  }
  if (remaining.size > 0) {
    // 사이클/누락 — 명시. 호출자가 로그를 보고 toolPlan 버그를 감지할 수 있도록.
    out.push(
      Array.from(remaining.keys()).map((id) => `__cycle:${id}`),
    );
  }
  return out;
}
