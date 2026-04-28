/**
 * WatchlistAction — /watchlist AI 코파일럿 액션 (R3 Phase 3d).
 */

import { stripFences } from "./_marker";

export type WatchlistAction =
  | { kind: "add_watch"; code: string; explanation: string }
  | { kind: "remove_watch"; code: string; explanation: string }
  | { kind: "clear_watch"; explanation: string }
  | { kind: "goto_stock"; code: string; explanation: string }
  | { kind: "no_action"; explanation: string };

export type WatchlistParseResult =
  | { ok: true; action: WatchlistAction; raw: string }
  | { ok: false; error: WatchlistParseError; raw?: string };

export type WatchlistParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_code"
  | "missing_field"
  | "invalid_field"
  | "redundant_action";

export type WatchlistAllowOpts = {
  /** 현재 보유 종목 — add_watch에 이미 있는 종목 또는 remove_watch에 없는 종목 차단. */
  currentWatched?: readonly string[];
};

export function parseWatchlistAction(
  text: string,
  nonce: string,
  allowedCodes: readonly string[],
  opts: WatchlistAllowOpts = {},
): WatchlistParseResult {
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
  return validate(parsed, raw, allowedCodes, opts);
}

function validate(
  input: unknown,
  raw: string,
  allowed: readonly string[],
  opts: WatchlistAllowOpts = {},
): WatchlistParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field", raw };
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string")
    return { ok: false, error: "missing_field", raw };
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string")
    return { ok: false, error: "missing_field", raw };
  const safeExpl = clip(explanation);
  const watched = opts.currentWatched;

  switch (kind) {
    case "add_watch":
    case "remove_watch":
    case "goto_stock": {
      const code = (input as { code?: unknown }).code;
      if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (!allowed.includes(code)) {
        return { ok: false, error: "unknown_code", raw };
      }
      // 이미 보유한 종목 add_watch 또는 없는 종목 remove_watch — 의미 없음.
      if (watched) {
        if (kind === "add_watch" && watched.includes(code)) {
          return { ok: false, error: "redundant_action", raw };
        }
        if (kind === "remove_watch" && !watched.includes(code)) {
          return { ok: false, error: "redundant_action", raw };
        }
      }
      return {
        ok: true,
        action: { kind, code, explanation: safeExpl } as WatchlistAction,
        raw,
      };
    }
    case "clear_watch":
      // 이미 비어있으면 의미 없음.
      if (watched && watched.length === 0) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "clear_watch", explanation: safeExpl },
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

export function summarizeWatchlistAction(a: WatchlistAction): string {
  switch (a.kind) {
    case "add_watch":
      return `워치리스트 추가 → ${a.code}`;
    case "remove_watch":
      return `워치리스트 제거 → ${a.code}`;
    case "clear_watch":
      return "워치리스트 모두 제거";
    case "goto_stock":
      return `종목 페이지 → ${a.code}`;
    case "no_action":
      return "변경 없음";
  }
}

export function buildWatchlistActionGuide(nonce: string): string {
  return [
    "[워치리스트 액션 envelope]",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    `  { "kind": "add_watch", "code": "6자리", "explanation": "..." }`,
    `  { "kind": "remove_watch", "code": "6자리", "explanation": "..." }`,
    `  { "kind": "clear_watch", "explanation": "..." }`,
    `  { "kind": "goto_stock", "code": "6자리", "explanation": "..." }`,
    `  { "kind": "no_action", "explanation": "..." }`,
    "",
    "엄수: 50종목 universe code만. 그 외 금지.",
    "",
    "⚠ 절대 규칙:",
    "- 마커는 반드시 <<<END:${nonce}>>>로 닫아야 한다. END 마커 누락 시 액션 무시.",
    "- 코드펜스 (\`\`\`json 또는 \`\`\`) 사용 절대 금지. 마커 안은 raw JSON만.",
    "- 마커 안에 단일 JSON 객체. 주석·여러 개 X.",

  ].join("\n");
}
