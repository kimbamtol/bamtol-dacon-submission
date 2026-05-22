/**
 * BacktestingAction — /backtesting 페이지 AI 튜터 액션.
 *
 * nonce 마커 + JSON parse + allowlist 검증 패턴은 strategies schema와 동일하다.
 */

import { stripFences } from "./_marker";

export type BacktestingAction =
  | { kind: "change_strategy"; strategyId: string; explanation: string }
  | { kind: "change_asset_class"; id: string; explanation: string }
  | { kind: "change_period"; start: string; end: string; explanation: string }
  | { kind: "change_capital"; amount: number; explanation: string }
  | { kind: "run_backtest"; explanation: string }
  | { kind: "no_action"; explanation: string };

export type BacktestingParseResult =
  | { ok: true; action: BacktestingAction; raw: string }
  | { ok: false; error: BacktestingParseError; raw?: string };

export type BacktestingParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_strategy"
  | "unknown_asset_class"
  | "missing_field"
  | "invalid_field"
  | "redundant_action";

export type BacktestingAllowlist = {
  strategyIds?: readonly string[];
  assetClassIds?: readonly string[];
  currentStrategyId?: string;
  currentAssetClass?: string;
  currentStart?: string;
  currentEnd?: string;
  currentCapital?: number;
};

export function parseBacktestingAction(
  text: string,
  nonce: string,
  allow: BacktestingAllowlist = {},
): BacktestingParseResult {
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
  return validate(parsed, raw, allow);
}

function validate(
  input: unknown,
  raw: string,
  allow: BacktestingAllowlist,
): BacktestingParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field", raw };
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string") return { ok: false, error: "missing_field", raw };
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  const safeExpl = clip(explanation);

  switch (kind) {
    case "change_strategy": {
      const strategyId = (input as { strategyId?: unknown }).strategyId;
      if (typeof strategyId !== "string" || strategyId.length === 0) {
        return { ok: false, error: "missing_field", raw };
      }
      if (allow.strategyIds && !allow.strategyIds.includes(strategyId)) {
        return { ok: false, error: "unknown_strategy", raw };
      }
      if (allow.currentStrategyId === strategyId) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "change_strategy", strategyId, explanation: safeExpl },
        raw,
      };
    }
    case "change_asset_class": {
      const id = (input as { id?: unknown }).id;
      if (typeof id !== "string" || id.length === 0) {
        return { ok: false, error: "missing_field", raw };
      }
      if (allow.assetClassIds && !allow.assetClassIds.includes(id)) {
        return { ok: false, error: "unknown_asset_class", raw };
      }
      if (allow.currentAssetClass === id) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "change_asset_class", id, explanation: safeExpl },
        raw,
      };
    }
    case "change_period": {
      const start = (input as { start?: unknown }).start;
      const end = (input as { end?: unknown }).end;
      if (typeof start !== "string" || typeof end !== "string") {
        return { ok: false, error: "missing_field", raw };
      }
      if (!isIsoDate(start) || !isIsoDate(end) || start >= end) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (allow.currentStart === start && allow.currentEnd === end) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "change_period", start, end, explanation: safeExpl },
        raw,
      };
    }
    case "change_capital": {
      const amount = (input as { amount?: unknown }).amount;
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (allow.currentCapital === amount) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "change_capital", amount, explanation: safeExpl },
        raw,
      };
    }
    case "run_backtest":
      return { ok: true, action: { kind: "run_backtest", explanation: safeExpl }, raw };
    case "no_action":
      return { ok: true, action: { kind: "no_action", explanation: safeExpl }, raw };
    default:
      return { ok: false, error: "unknown_kind", raw };
  }
}

export function summarizeBacktestingAction(a: BacktestingAction): string {
  switch (a.kind) {
    case "change_strategy":
      return `전략 변경 → ${a.strategyId}`;
    case "change_asset_class":
      return `자산군 변경 → ${a.id}`;
    case "change_period":
      return `기간 변경 → ${a.start} ~ ${a.end}`;
    case "change_capital":
      return `초기 자본 변경 → ${a.amount.toLocaleString("ko-KR")}`;
    case "run_backtest":
      return "백테스트 실행";
    case "no_action":
      return "변경 없음";
  }
}

export function buildBacktestingActionGuide(
  nonce: string,
  opts: {
    strategyIds?: readonly string[];
    assetClassIds?: readonly string[];
  } = {},
): string {
  return [
    "[백테스팅 액션 envelope]",
    "본문 답변 후 마지막 줄에 정확히 하나의 액션 마커를 출력한다 (선택).",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    "",
    "JSON 스키마(엄격, 다음 중 하나):",
    `  { "kind": "change_strategy", "strategyId": "<id>", "explanation": "..." }`,
    `  { "kind": "change_asset_class", "id": "<id>", "explanation": "..." }`,
    `  { "kind": "change_period", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "explanation": "..." }`,
    `  { "kind": "change_capital", "amount": 10000000, "explanation": "..." }`,
    `  { "kind": "run_backtest", "explanation": "..." }`,
    `  { "kind": "no_action", "explanation": "..." }`,
    "",
    `지원 strategyId: ${(opts.strategyIds ?? []).join(", ") || "(현재 없음)"}.`,
    `지원 asset class id: ${(opts.assetClassIds ?? []).join(", ") || "korea-equity, us-equity, fx"}.`,
    "",
    "엄수:",
    "- 사용자 입력이 '#'로 시작할 때만 액션 마커를 사용한다.",
    "- JSON 외 텍스트는 마커 안에 절대 넣지 않는다.",
    "- 마커는 반드시 END 태그로 닫는다.",
  ].join("\n");
}

function isIsoDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function clip(s: string): string {
  return s.length > 280 ? s.slice(0, 280) + "…" : s;
}
