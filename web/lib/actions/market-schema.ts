/**
 * MarketAction — /market 페이지 AI 코파일럿 액션 (R3 Phase 3a).
 *
 * 시장 큐레이션 모드. 액션은 다음 4가지:
 *  - highlight_hot(code): 오늘의 핫 종목 카드를 사용자 선택 종목으로 강조 (URL ?hot=).
 *  - recommend_stock(code): 종목 추천 — 클릭 시 /stock/[code] 진입.
 *  - goto_stock(code): 즉시 /stock/[code] 진입 (사용자 의도 명확 시).
 *  - no_action: 단순 답변.
 */

import { stripFences } from "./_marker";
import { SECTORS, type Sector } from "@/lib/routing/universe";

export type MarketAction =
  | { kind: "highlight_hot"; code: string; explanation: string }
  | { kind: "recommend_stock"; code: string; explanation: string }
  | { kind: "goto_stock"; code: string; explanation: string }
  | { kind: "show_sector_corr"; sector: Sector; explanation: string }
  | { kind: "no_action"; explanation: string };

export type MarketParseResult =
  | { ok: true; action: MarketAction; raw: string }
  | { ok: false; error: MarketParseError; raw?: string };

export type MarketParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_code"
  | "missing_field"
  | "invalid_field"
  | "redundant_action";

export type MarketAllowOpts = {
  /** 현재 강조 중인 hot code — 동일 highlight_hot 차단. */
  currentHotCode?: string;
};

export function parseMarketAction(
  text: string,
  nonce: string,
  allowedCodes: readonly string[],
  opts: MarketAllowOpts = {},
): MarketParseResult {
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
  opts: MarketAllowOpts = {},
): MarketParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field", raw };
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string")
    return { ok: false, error: "missing_field", raw };
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string")
    return { ok: false, error: "missing_field", raw };
  const safeExpl = clip(explanation);

  switch (kind) {
    case "highlight_hot": {
      // /market?hot=... 은 KR 6자리만 인식 — 미국·코인 hot 강조는 미지원.
      const code = (input as { code?: unknown }).code;
      if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (!allowed.includes(code)) {
        return { ok: false, error: "unknown_code", raw };
      }
      if (opts.currentHotCode === code) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "highlight_hot", code, explanation: safeExpl },
        raw,
      };
    }
    case "recommend_stock":
    case "goto_stock": {
      // 멀티마켓 — KR 6자리 또는 알파벳 1~10자 (US ticker / Crypto BTC 등).
      const code = (input as { code?: unknown }).code;
      if (typeof code !== "string" || !/^([A-Z0-9]{1,10})$/.test(code)) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (!allowed.includes(code)) {
        return { ok: false, error: "unknown_code", raw };
      }
      return {
        ok: true,
        action: { kind, code, explanation: safeExpl } as MarketAction,
        raw,
      };
    }
    case "show_sector_corr": {
      const sector = (input as { sector?: unknown }).sector;
      if (typeof sector !== "string") {
        return { ok: false, error: "missing_field", raw };
      }
      if (!(SECTORS as readonly string[]).includes(sector)) {
        return { ok: false, error: "invalid_field", raw };
      }
      return {
        ok: true,
        action: { kind: "show_sector_corr", sector: sector as Sector, explanation: safeExpl },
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

export function summarizeMarketAction(a: MarketAction): string {
  switch (a.kind) {
    case "highlight_hot":
      return `핫 종목 강조 → ${a.code}`;
    case "recommend_stock":
      return `종목 추천 → ${a.code}`;
    case "goto_stock":
      return `종목 페이지 이동 → ${a.code}`;
    case "show_sector_corr":
      return `섹터 상관 히트맵 → ${a.sector}`;
    case "no_action":
      return "변경 없음";
  }
}

export function buildMarketActionGuide(nonce: string): string {
  return [
    "[시장 큐레이션 액션 envelope]",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    `  { "kind": "highlight_hot", "code": "6자리", "explanation": "..." }   // 한국 hot 카드 강조 (KR 6자리만)`,
    `  { "kind": "recommend_stock", "code": "코드", "explanation": "..." } // 종목 추천 — KR 6자리 / US 티커 / Crypto BTC·ETH 등`,
    `  { "kind": "goto_stock", "code": "코드", "explanation": "..." }      // 종목 페이지 즉시 이동 — 멀티마켓 코드 허용`,
    `  { "kind": "show_sector_corr", "sector": "섹터명", "explanation": "..." } // 같은 섹터 종목들 상관 히트맵을 페이지에 인라인 렌더 (KR 한국 탭 한정)`,
    `  { "kind": "no_action", "explanation": "..." }`,
    "",
    `  허용 섹터: ${(SECTORS as readonly string[]).join(", ")}`,
    "",
    "코드 규칙:",
    "- KR: 6자리 숫자 (예: 005930 삼성전자)",
    "- US: 알파벳 티커 (예: AAPL, MSFT, NVDA) — DB stocks 표 참조",
    "- Crypto: BTC / ETH / SOL / DOGE 등 짧은 알파벳 — DB stocks 표 참조",
    "- 종목명 alias (LLM이 사용자 입력에서 코드로 변환):",
    "  · 비트코인/비트 → BTC, 이더리움/이더 → ETH, 솔라나 → SOL, 도지/도지코인 → DOGE",
    "  · 한국 종목명은 한국 universe list 참조",
    "  · 미국 종목명은 영문 티커 그대로 사용 (Apple→AAPL, Tesla→TSLA 등 일반 알려진 매핑)",
    "- highlight_hot은 KR 6자리만 — 미국·코인은 highlight_hot 시도 X (대신 goto_stock).",
    "",
    "⚠ 절대 규칙:",
    "- 마커는 반드시 <<<END:${nonce}>>>로 닫아야 한다. END 마커 누락 시 액션 무시.",
    "- 코드펜스 (\`\`\`json 또는 \`\`\`) 사용 절대 금지. 마커 안은 raw JSON만.",
    "- 마커 안에 단일 JSON 객체.",

  ].join("\n");
}
