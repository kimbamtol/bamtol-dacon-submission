/**
 * ExploreAction — /explore 종목 탐색 AI 코파일럿 액션 (R3 Phase 3c).
 */

import { stripFences } from "./_marker";

import { SECTORS, type Sector } from "@/lib/routing/universe";

export type ExploreAction =
  | { kind: "filter_sector"; sector: Sector; explanation: string }
  | { kind: "clear_filter"; explanation: string }
  | { kind: "recommend_stock"; code: string; explanation: string }
  | { kind: "goto_stock"; code: string; explanation: string }
  | { kind: "no_action"; explanation: string };

export type ExploreParseResult =
  | { ok: true; action: ExploreAction; raw: string }
  | { ok: false; error: ExploreParseError; raw?: string };

export type ExploreParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_sector"
  | "unknown_code"
  | "missing_field"
  | "invalid_field"
  | "redundant_action";

export type ExploreAllowOpts = {
  /** 현재 활성 섹터 필터. 동일 섹터 filter_sector 차단. */
  currentSector?: string;
};

function isSector(v: unknown): v is Sector {
  return typeof v === "string" && (SECTORS as readonly string[]).includes(v);
}

export function parseExploreAction(
  text: string,
  nonce: string,
  allowedCodes: readonly string[],
  opts: ExploreAllowOpts = {},
): ExploreParseResult {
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
  allowedCodes: readonly string[],
  opts: ExploreAllowOpts = {},
): ExploreParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field", raw };
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string")
    return { ok: false, error: "missing_field", raw };
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string")
    return { ok: false, error: "missing_field", raw };
  const safeExpl = clip(explanation);

  switch (kind) {
    case "filter_sector": {
      const rawSector = (input as { sector?: unknown }).sector;
      const sector = typeof rawSector === "string" ? rawSector.trim() : rawSector;
      if (!isSector(sector)) {
        return { ok: false, error: "unknown_sector", raw };
      }
      // 이미 같은 섹터로 필터링 중이면 의미 없음.
      if (opts.currentSector === sector) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "filter_sector", sector, explanation: safeExpl },
        raw,
      };
    }
    case "clear_filter":
      // 필터 없는데 또 clear — 의미 없음.
      if (!opts.currentSector) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "clear_filter", explanation: safeExpl },
        raw,
      };
    case "recommend_stock":
    case "goto_stock": {
      const code = (input as { code?: unknown }).code;
      if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (!allowedCodes.includes(code)) {
        return { ok: false, error: "unknown_code", raw };
      }
      return {
        ok: true,
        action: { kind, code, explanation: safeExpl } as ExploreAction,
        raw,
      };
    }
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

export function summarizeExploreAction(a: ExploreAction): string {
  switch (a.kind) {
    case "filter_sector":
      return `섹터 필터: ${a.sector}`;
    case "clear_filter":
      return "섹터 필터 해제";
    case "recommend_stock":
      return `종목 추천 → ${a.code}`;
    case "goto_stock":
      return `종목 페이지 → ${a.code}`;
    case "no_action":
      return "변경 없음";
  }
}

export function buildExploreActionGuide(nonce: string): string {
  return [
    "[종목 탐색 액션 envelope]",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    `  { "kind": "filter_sector", "sector": "<섹터>", "explanation": "..." }   // 사용자가 섹터 명시("반도체로 필터")`,
    `  { "kind": "clear_filter", "explanation": "..." }                       // 사용자가 해제 명시("필터 해제")`,
    `  { "kind": "goto_stock", "code": "6자리", "explanation": "..." }         // 사용자가 종목 명시 + 페이지 이동 명시("삼성전자 보여줘")`,
    `  { "kind": "recommend_stock", "code": "6자리", "explanation": "..." }    // 사용자가 종목을 모르는 상태에서 페이지 이동을 명시 위탁("아무 한 종목 보여줘"). 정보성 추천에 사용 X`,
    `  { "kind": "no_action", "explanation": "..." }                          // 정보 요청 / 모호 / 단순 답변 — 본문만`,
    "",
    `섹터 enum: ${SECTORS.join(" / ")}`,
    "그 외 섹터·코드 금지. 한국 50종 universe code만.",
    "",
    "⚠ 절대 규칙:",
    "- 본문 1~2 단락 의무. 본문 없이 마커만 emit 금지.",
    "- 마커는 반드시 <<<END:${nonce}>>>로 닫아야 한다. END 마커 누락 시 액션 무시.",
    "- 코드펜스 (\`\`\`json 또는 \`\`\`) 사용 절대 금지. 마커 안은 raw JSON만.",
    "- 마커 안에 단일 JSON 객체. 주석·여러 개 X.",
    "- 정보 요청('어느 섹터가 강세야?', '거래량 많은 종목')에는 본문만, 마커 생략 또는 no_action.",

  ].join("\n");
}
