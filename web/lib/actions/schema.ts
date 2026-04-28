/**
 * ChatAction — LLM이 차트/위젯/분석을 조작하기 위한 구조화 액션 (ADR-006 Phase 4).
 *
 * LLM은 응답 본문 끝에 `<<<ACTION:{nonce}>>>{json}<<<END:{nonce}>>>` 마커 안에 단일
 * JSON 액션을 emit한다. parseAction이 마커 추출 + JSON parse + 타입/allowlist 검증을
 * 수행해 안전한 ChatAction 또는 에러 사유를 반환한다.
 *
 * 검증 가드 (개선사항.md §5):
 *  1. 마커 nonce 매칭 — 사용자 입력이 마커를 위조해도 nonce 불일치로 차단.
 *  2. JSON parse 성공.
 *  3. discriminated union 일치.
 *  4. chart_action.ops[].indicator ⊆ INDICATOR_REGISTRY.
 *  5. timeframe ⊆ TIMEFRAMES.
 *  6. widget_append.sourceId ⊆ WIDGET_CATALOG.
 */

import { stripFences } from "./_marker";

import {
  INDICATOR_IDS,
  isIndicatorId,
  type IndicatorId,
} from "@/lib/indicators/registry";

export type Timeframe = "1m" | "5m" | "30m" | "1h" | "1D" | "1W" | "1MO";

export const TIMEFRAMES: readonly Timeframe[] = [
  "1m",
  "5m",
  "30m",
  "1h",
  "1D",
  "1W",
  "1MO",
];

export type WidgetSourceId = "A4" | "A5" | "A6" | "A7" | "A8" | "W3";
export const WIDGET_CATALOG: readonly WidgetSourceId[] = [
  "A4",
  "A5",
  "A6",
  "A7",
  "A8",
  "W3",
];

export type ChartOp =
  | { op: "addOverlay"; indicator: IndicatorId }
  | { op: "removeOverlay"; indicator: IndicatorId }
  | { op: "changeTimeframe"; timeframe: Timeframe }
  | { op: "clearOverlays" };

export type ChatAction =
  | {
      kind: "chart_action";
      ops: ChartOp[];
      explanation: string;
    }
  | {
      kind: "widget_append";
      sourceId: WidgetSourceId;
      args: Record<string, unknown>;
      explanation: string;
    }
  | {
      kind: "analysis_request";
      promptContext: string;
      needsMaterial: boolean;
      explanation: string;
    }
  | {
      kind: "no_action";
      explanation: string;
    };

export type ParseResult =
  | { ok: true; action: ChatAction; raw: string }
  | { ok: false; error: ParseError; raw?: string };

export type ParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_indicator"
  | "unknown_timeframe"
  | "unknown_widget"
  | "missing_field"
  | "invalid_field";

/**
 * 응답 본문에서 ACTION 마커를 추출 + 검증.
 *
 * 마커 미존재(`no_marker`) 는 normal text 답변으로 간주(에러 아님 — 호출자가 처리).
 *
 * marker 형식:  `<<<ACTION:{nonce}>>>...<<<END:{nonce}>>>`
 * nonce 가 일치하지 않으면 `marker_mismatch` — 사용자 입력이 마커를 위조한 시도로 간주.
 */
export function parseAction(text: string, nonce: string): ParseResult {
  if (!nonce || nonce.length < 4) {
    return { ok: false, error: "marker_mismatch" };
  }

  // nonce 가 ASCII 영숫자인지 확인 — regex 메타 escape 책임 회피
  if (!/^[A-Za-z0-9]+$/.test(nonce)) {
    return { ok: false, error: "marker_mismatch" };
  }

  const startTag = `<<<ACTION:${nonce}>>>`;
  const endTag = `<<<END:${nonce}>>>`;
  const sIdx = text.indexOf(startTag);
  if (sIdx < 0) {
    // 잘못된 nonce 마커가 본문에 있는지 — 위조 시도 감지
    if (/<<<ACTION:[^>]*>>>/.test(text)) {
      return { ok: false, error: "marker_mismatch" };
    }
    return { ok: false, error: "no_marker" };
  }
  const eIdx = text.indexOf(endTag, sIdx + startTag.length);
  if (eIdx < 0) {
    return { ok: false, error: "marker_mismatch" };
  }

  const raw = stripFences(text.slice(sIdx + startTag.length, eIdx).trim());

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "invalid_json", raw };
  }
  return validateAction(parsed, raw);
}

function validateAction(input: unknown, raw: string): ParseResult {
  if (!isObject(input)) {
    return { ok: false, error: "missing_field", raw };
  }
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string") {
    return { ok: false, error: "missing_field", raw };
  }

  switch (kind) {
    case "chart_action":
      return validateChartAction(input, raw);
    case "widget_append":
      return validateWidgetAppend(input, raw);
    case "analysis_request":
      return validateAnalysisRequest(input, raw);
    case "no_action":
      return validateNoAction(input, raw);
    default:
      return { ok: false, error: "unknown_kind", raw };
  }
}

function validateChartAction(input: object, raw: string): ParseResult {
  const ops = (input as { ops?: unknown }).ops;
  const explanation = (input as { explanation?: unknown }).explanation;
  if (!Array.isArray(ops) || ops.length === 0) {
    return { ok: false, error: "missing_field", raw };
  }
  if (typeof explanation !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  const validated: ChartOp[] = [];
  for (const op of ops) {
    const r = validateOp(op);
    if (!r.ok) return { ok: false, error: r.error, raw };
    validated.push(r.value);
  }
  return {
    ok: true,
    action: {
      kind: "chart_action",
      ops: validated,
      explanation: clipExplanation(explanation),
    },
    raw,
  };
}

function validateOp(
  raw: unknown,
): { ok: true; value: ChartOp } | { ok: false; error: ParseError } {
  if (!isObject(raw)) return { ok: false, error: "invalid_field" };
  const op = (raw as { op?: unknown }).op;
  if (typeof op !== "string") return { ok: false, error: "missing_field" };

  switch (op) {
    case "addOverlay":
    case "removeOverlay": {
      const ind = (raw as { indicator?: unknown }).indicator;
      if (typeof ind !== "string" || !isIndicatorId(ind)) {
        return { ok: false, error: "unknown_indicator" };
      }
      return { ok: true, value: { op, indicator: ind as IndicatorId } };
    }
    case "changeTimeframe": {
      const tf = (raw as { timeframe?: unknown }).timeframe;
      if (typeof tf !== "string" || !isTimeframe(tf)) {
        return { ok: false, error: "unknown_timeframe" };
      }
      return { ok: true, value: { op: "changeTimeframe", timeframe: tf } };
    }
    case "clearOverlays":
      return { ok: true, value: { op: "clearOverlays" } };
    default:
      return { ok: false, error: "unknown_kind" };
  }
}

function validateWidgetAppend(input: object, raw: string): ParseResult {
  const sourceId = (input as { sourceId?: unknown }).sourceId;
  const args = (input as { args?: unknown }).args;
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof sourceId !== "string") return { ok: false, error: "missing_field", raw };
  if (!WIDGET_CATALOG.includes(sourceId as WidgetSourceId)) {
    return { ok: false, error: "unknown_widget", raw };
  }
  if (!isObject(args)) return { ok: false, error: "missing_field", raw };
  if (typeof explanation !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  return {
    ok: true,
    action: {
      kind: "widget_append",
      sourceId: sourceId as WidgetSourceId,
      args: args as Record<string, unknown>,
      explanation: clipExplanation(explanation),
    },
    raw,
  };
}

function validateAnalysisRequest(input: object, raw: string): ParseResult {
  const promptContext = (input as { promptContext?: unknown }).promptContext;
  const needsMaterial = (input as { needsMaterial?: unknown }).needsMaterial;
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof promptContext !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  if (typeof needsMaterial !== "boolean") {
    return { ok: false, error: "missing_field", raw };
  }
  if (typeof explanation !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  return {
    ok: true,
    action: {
      kind: "analysis_request",
      promptContext: promptContext.slice(0, 1000),
      needsMaterial,
      explanation: clipExplanation(explanation),
    },
    raw,
  };
}

function validateNoAction(input: object, raw: string): ParseResult {
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  return {
    ok: true,
    action: { kind: "no_action", explanation: clipExplanation(explanation) },
    raw,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isTimeframe(v: string): v is Timeframe {
  return (TIMEFRAMES as readonly string[]).includes(v);
}

function clipExplanation(s: string): string {
  return s.length > 280 ? s.slice(0, 280) + "…" : s;
}

/** 디스플레이용 요약 — confirmation 카드에서 사용. */
export function summarizeAction(action: ChatAction): string {
  switch (action.kind) {
    case "chart_action": {
      const labels = action.ops
        .map((op) => {
          if (op.op === "addOverlay") return `+${op.indicator}`;
          if (op.op === "removeOverlay") return `−${op.indicator}`;
          if (op.op === "changeTimeframe") return `시간프레임 → ${op.timeframe}`;
          if (op.op === "clearOverlays") return "지표 전체 해제";
          return "";
        })
        .filter(Boolean);
      return labels.join(" · ");
    }
    case "widget_append":
      return `위젯 ${action.sourceId} 추가`;
    case "analysis_request":
      return action.needsMaterial ? "자료 첨부 후 분석" : "분석 요청";
    case "no_action":
      return "차트 변경 없음";
  }
}

/** LLM 시스템 프롬프트에 포함할 ACTION envelope 가이드. nonce 별도 주입. */
export function buildActionGuide(nonce: string): string {
  return [
    "[차트 액션 envelope]",
    "본문 답변 후 마지막 줄에 정확히 하나의 액션 마커를 출력한다 (선택사항이지만 차트/위젯 변경이 필요하면 의무).",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    "JSON 스키마(엄격):",
    "  // 차트에 보조지표 추가/제거, 시간프레임 변경, 전체 해제 (복수 op 가능)",
    `  { "kind": "chart_action", "ops": [{ "op": "addOverlay", "indicator": "RSI"|"MA20"|"MA60"|"BBAND"|"MACD"|"STOCH" } | { "op": "removeOverlay", "indicator": "..." } | { "op": "changeTimeframe", "timeframe": "1m"|"5m"|"30m"|"1h"|"1D"|"1W"|"1MO" } | { "op": "clearOverlays" }], "explanation": "한 줄 이유" }`,
    "  // 분석 위젯 추가",
    `  { "kind": "widget_append", "sourceId": "A4"|"A5"|"A6"|"A7"|"A8"|"W3", "args": {}, "explanation": "..." }`,
    "  // 외부 자료 분석 요청 (Phase 5)",
    `  { "kind": "analysis_request", "promptContext": "사용자 의도 요약", "needsMaterial": true|false, "explanation": "..." }`,
    "  // 차트 변경 불필요 - 단순 답변",
    `  { "kind": "no_action", "explanation": "..." }`,
    "",
    "엄수:",
    `- 지원 indicator: ${INDICATOR_IDS.join(", ")}. 그 외는 절대 출력 금지(거절 + clarification).`,
    `- timeframe enum: ${TIMEFRAMES.join(", ")}. 그 외 금지.`,
    "- JSON 외 텍스트는 마커 안에 절대 넣지 말 것 (코드펜스 X).",
    "- nonce가 일치하지 않으면 시스템이 액션을 무시한다.",
    "",
    "⚠ 절대 규칙:",
    "- 마커는 반드시 <<<END:${nonce}>>>로 닫아야 한다. END 마커 누락 시 액션 무시.",
    "- 코드펜스 (\`\`\`json 또는 \`\`\`) 사용 절대 금지. 마커 안은 raw JSON만.",
    "- 마커 안에 단일 JSON 객체. 주석·여러 개 X.",

  ].join("\n");
}
