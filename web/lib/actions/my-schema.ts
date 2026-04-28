/**
 * MyAction — /my 나만의 대시보드 AI 코파일럿 액션 (R3 Phase 3b).
 *
 * 액션:
 *  - add_widget(widgetId): W0~W6 중 하나 layout에 추가
 *  - remove_widget(widgetId): layout에서 제거
 *  - reorder_widgets(order): 새 순서로 layout 교체
 *  - reset_layout: 기본 layout 복원
 *  - no_action: 단순 답변
 */

import { stripFences } from "./_marker";

const ALLOWED_WIDGETS = ["W0", "W1", "W2", "W3", "W4", "W5", "W6"] as const;
export type MyWidgetId = (typeof ALLOWED_WIDGETS)[number];

export type MyAction =
  | { kind: "add_widget"; widgetId: MyWidgetId; explanation: string }
  | { kind: "remove_widget"; widgetId: MyWidgetId; explanation: string }
  | { kind: "reorder_widgets"; order: MyWidgetId[]; explanation: string }
  | { kind: "reset_layout"; explanation: string }
  | { kind: "no_action"; explanation: string };

export type MyParseResult =
  | { ok: true; action: MyAction; raw: string }
  | { ok: false; error: MyParseError; raw?: string };

export type MyParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_widget"
  | "missing_field"
  | "invalid_field";

function isWidget(v: unknown): v is MyWidgetId {
  return typeof v === "string" && (ALLOWED_WIDGETS as readonly string[]).includes(v);
}

export function parseMyAction(text: string, nonce: string): MyParseResult {
  if (!nonce || nonce.length < 4 || !/^[A-Za-z0-9]+$/.test(nonce)) {
    return { ok: false, error: "marker_mismatch" };
  }
  const startTag = `<<<ACTION:${nonce}>>>`;
  const endTag = `<<<END:${nonce}>>>`;
  const sIdx = text.indexOf(startTag);
  if (sIdx < 0) {
    if (/<<<ACTION:[^>]*>>>/.test(text)) {
      return { ok: false, error: "marker_mismatch" };
    }
    return { ok: false, error: "no_marker" };
  }
  const eIdx = text.indexOf(endTag, sIdx + startTag.length);
  if (eIdx < 0) return { ok: false, error: "marker_mismatch" };

  const raw = stripFences(text.slice(sIdx + startTag.length, eIdx).trim());
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "invalid_json", raw };
  }
  return validate(parsed, raw);
}

function validate(input: unknown, raw: string): MyParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field", raw };
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string")
    return { ok: false, error: "missing_field", raw };
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string")
    return { ok: false, error: "missing_field", raw };
  const safeExpl = clip(explanation);

  switch (kind) {
    case "add_widget":
    case "remove_widget": {
      const widgetId = (input as { widgetId?: unknown }).widgetId;
      if (!isWidget(widgetId)) {
        return { ok: false, error: "unknown_widget", raw };
      }
      return {
        ok: true,
        action: { kind, widgetId, explanation: safeExpl },
        raw,
      };
    }
    case "reorder_widgets": {
      const order = (input as { order?: unknown }).order;
      if (!Array.isArray(order) || order.length === 0) {
        return { ok: false, error: "invalid_field", raw };
      }
      const valid: MyWidgetId[] = [];
      const seen = new Set<string>();
      for (const w of order) {
        if (!isWidget(w) || seen.has(w)) {
          return { ok: false, error: "unknown_widget", raw };
        }
        valid.push(w);
        seen.add(w);
      }
      return {
        ok: true,
        action: { kind: "reorder_widgets", order: valid, explanation: safeExpl },
        raw,
      };
    }
    case "reset_layout":
      return {
        ok: true,
        action: { kind: "reset_layout", explanation: safeExpl },
        raw,
      };
    case "no_action":
      return {
        ok: true,
        action: { kind: "no_action", explanation: safeExpl },
        raw,
      };
    default:
      return { ok: false, error: "unknown_kind", raw };
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function clip(s: string): string {
  return s.length > 280 ? s.slice(0, 280) + "…" : s;
}

export function summarizeMyAction(a: MyAction): string {
  switch (a.kind) {
    case "add_widget":
      return `위젯 ${a.widgetId} 추가`;
    case "remove_widget":
      return `위젯 ${a.widgetId} 제거`;
    case "reorder_widgets":
      return `순서 변경 → ${a.order.join(" · ")}`;
    case "reset_layout":
      return "기본 layout 복원";
    case "no_action":
      return "변경 없음";
  }
}

export function buildMyActionGuide(nonce: string): string {
  return [
    "[나만의 대시보드 액션 envelope]",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    "JSON 스키마:",
    `  { "kind": "add_widget", "widgetId": "W0|W1|W2|W3|W4|W5|W6", "explanation": "이유" }`,
    `  { "kind": "remove_widget", "widgetId": "...", "explanation": "..." }`,
    `  { "kind": "reorder_widgets", "order": ["W0","W3","W5"], "explanation": "..." }`,
    `  { "kind": "reset_layout", "explanation": "..." }`,
    `  { "kind": "no_action", "explanation": "..." }`,
    "",
    "[위젯 카탈로그]",
    "  W0 오늘의 발견 (이상치·구조·전략)",
    "  W1 시장 지수 (KOSPI/KOSDAQ 차트)",
    "  W2 종목 히트맵 (50종목 등락률)",
    "  W3 워치리스트 (즐겨찾기)",
    "  W4 변동성·모멘텀 산포도",
    "  W5 전략 5축 톱3",
    "  W6 드로다운 모니터",
    "",
    "엄수: 위 7개 외 위젯 ID 금지. JSON 외 텍스트 마커 안 금지.",
    "",
    "⚠ 절대 규칙:",
    "- 마커는 반드시 <<<END:${nonce}>>>로 닫아야 한다. END 마커 누락 시 액션 무시.",
    "- 코드펜스 (\`\`\`json 또는 \`\`\`) 사용 절대 금지. 마커 안은 raw JSON만.",
    "- 마커 안에 단일 JSON 객체. 주석·여러 개 X.",

  ].join("\n");
}
