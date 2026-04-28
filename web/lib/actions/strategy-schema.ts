/**
 * StrategyAction — /strategies 페이지 AI 코파일럿 액션 (ADR-007 Phase A + 사용자 정의 전략).
 *
 * 종목 페이지의 ChatAction(차트 조작)과 의미가 다르므로 별도 schema로 분리.
 * nonce 마커 + JSON parse + allowlist 검증 패턴은 lib/actions/schema.ts와 동일.
 *
 * Action 종류:
 *  - select_preset:           사전계산 프리셋 카드로 이동 (URL ?preset=)
 *  - select_ticker:           같은 전략 안에서 다른 종목 detail (URL ?code=)
 *  - goto_stock:              종목 페이지(/stock/[code])로 진입 권유
 *  - create_custom_strategy:  사용자가 튜닝한 커스텀 전략 추가 (단일 또는 AND/OR 결합)
 *  - delete_custom_strategy:  커스텀 전략 제거 (id로)
 *  - select_custom_strategy:  내 전략 선택 (UI에서 highlight)
 *  - no_action:               단순 답변
 */

import { stripFences } from "./_marker";
import {
  BASE_STRATEGY_KEYS,
  STRATEGY_SPECS,
  type BaseStrategyKey,
  type ComboLogic,
  type CustomStrategyDef,
  type SingleStrategySpec,
} from "../strategy-tuning/spec";
import { customKey, normalizeDef } from "../strategy-tuning/lookup";

export type StrategyAction =
  | { kind: "select_preset"; presetKey: string; explanation: string }
  | {
      kind: "select_ticker";
      presetKey?: string;
      code: string;
      explanation: string;
    }
  | { kind: "goto_stock"; code: string; explanation: string }
  | {
      kind: "create_custom_strategy";
      def: CustomStrategyDef;
      name?: string;
      explanation: string;
    }
  | { kind: "delete_custom_strategy"; customId: string; explanation: string }
  | { kind: "select_custom_strategy"; customId: string; explanation: string }
  | { kind: "no_action"; explanation: string };

export type StrategyParseResult =
  | { ok: true; action: StrategyAction; raw: string }
  | { ok: false; error: StrategyParseError; raw?: string };

export type StrategyParseError =
  | "no_marker"
  | "marker_mismatch"
  | "invalid_json"
  | "unknown_kind"
  | "unknown_preset"
  | "unknown_code"
  | "unknown_base"
  | "unknown_custom"
  | "missing_field"
  | "invalid_field"
  | "duplicate_custom"
  | "max_custom_reached"
  | "redundant_action";

export type StrategyAllowlist = {
  presetKeys: readonly string[];
  codes: readonly string[];
  /** 현재 컨텍스트 — 동일 값으로 select_preset/select_ticker emit 시 차단. */
  currentPresetKey?: string;
  currentCode?: string;
  /** 현재 사용자 보유 커스텀 전략 (id 매칭용). */
  customStrategies?: ReadonlyArray<{ id: string; name: string; key: string }>;
  /** 추가 가능 슬롯 (max - 현재). 0이면 create_custom_strategy 거절. */
  customSlotsRemaining?: number;
};

export function parseStrategyAction(
  text: string,
  nonce: string,
  allow: StrategyAllowlist,
): StrategyParseResult {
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
  return validateStrategyAction(parsed, raw, allow);
}

function validateStrategyAction(
  input: unknown,
  raw: string,
  allow: StrategyAllowlist,
): StrategyParseResult {
  if (!isObject(input)) {
    return { ok: false, error: "missing_field", raw };
  }
  const kind = (input as { kind?: unknown }).kind;
  if (typeof kind !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  const explanation = (input as { explanation?: unknown }).explanation;
  if (typeof explanation !== "string") {
    return { ok: false, error: "missing_field", raw };
  }
  const safeExpl = clipExplanation(explanation);

  switch (kind) {
    case "select_preset": {
      const presetKey = (input as { presetKey?: unknown }).presetKey;
      if (typeof presetKey !== "string") {
        return { ok: false, error: "missing_field", raw };
      }
      if (!allow.presetKeys.includes(presetKey)) {
        return { ok: false, error: "unknown_preset", raw };
      }
      if (allow.currentPresetKey && allow.currentPresetKey === presetKey) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "select_preset", presetKey, explanation: safeExpl },
        raw,
      };
    }
    case "select_ticker": {
      const code = (input as { code?: unknown }).code;
      if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (!allow.codes.includes(code)) {
        return { ok: false, error: "unknown_code", raw };
      }
      const pk = (input as { presetKey?: unknown }).presetKey;
      const presetKey =
        typeof pk === "string" && allow.presetKeys.includes(pk) ? pk : undefined;
      if (
        allow.currentCode &&
        allow.currentCode === code &&
        (!presetKey || presetKey === allow.currentPresetKey)
      ) {
        return { ok: false, error: "redundant_action", raw };
      }
      return {
        ok: true,
        action: { kind: "select_ticker", code, presetKey, explanation: safeExpl },
        raw,
      };
    }
    case "goto_stock": {
      const code = (input as { code?: unknown }).code;
      if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        return { ok: false, error: "invalid_field", raw };
      }
      if (!allow.codes.includes(code)) {
        return { ok: false, error: "unknown_code", raw };
      }
      return {
        ok: true,
        action: { kind: "goto_stock", code, explanation: safeExpl },
        raw,
      };
    }
    case "create_custom_strategy": {
      const defRaw = (input as { def?: unknown }).def;
      const validated = parseCustomStrategyDef(defRaw);
      if (!validated.ok) {
        return { ok: false, error: validated.error, raw };
      }
      const normalized = normalizeDef(validated.def);
      // duplicate 체크
      const existingKeys = (allow.customStrategies ?? []).map((c) => c.key);
      if (existingKeys.includes(customKey(normalized))) {
        return { ok: false, error: "duplicate_custom", raw };
      }
      if (allow.customSlotsRemaining !== undefined && allow.customSlotsRemaining <= 0) {
        return { ok: false, error: "max_custom_reached", raw };
      }
      const nameRaw = (input as { name?: unknown }).name;
      const name =
        typeof nameRaw === "string" && nameRaw.trim().length > 0
          ? nameRaw.trim().slice(0, 40)
          : undefined;
      return {
        ok: true,
        action: {
          kind: "create_custom_strategy",
          def: normalized,
          name,
          explanation: safeExpl,
        },
        raw,
      };
    }
    case "delete_custom_strategy": {
      const customId = (input as { customId?: unknown }).customId;
      if (typeof customId !== "string" || customId.length === 0) {
        return { ok: false, error: "missing_field", raw };
      }
      const ids = (allow.customStrategies ?? []).map((c) => c.id);
      if (!ids.includes(customId)) {
        return { ok: false, error: "unknown_custom", raw };
      }
      return {
        ok: true,
        action: { kind: "delete_custom_strategy", customId, explanation: safeExpl },
        raw,
      };
    }
    case "select_custom_strategy": {
      const customId = (input as { customId?: unknown }).customId;
      if (typeof customId !== "string" || customId.length === 0) {
        return { ok: false, error: "missing_field", raw };
      }
      const ids = (allow.customStrategies ?? []).map((c) => c.id);
      if (!ids.includes(customId)) {
        return { ok: false, error: "unknown_custom", raw };
      }
      return {
        ok: true,
        action: { kind: "select_custom_strategy", customId, explanation: safeExpl },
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

type DefParseResult =
  | { ok: true; def: CustomStrategyDef }
  | { ok: false; error: StrategyParseError };

function parseCustomStrategyDef(input: unknown): DefParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field" };
  const dkind = (input as { kind?: unknown }).kind;
  if (dkind === "single") {
    const spec = parseSingleSpec((input as { spec?: unknown }).spec);
    if (!spec.ok) return { ok: false, error: spec.error };
    return { ok: true, def: { kind: "single", spec: spec.spec } };
  }
  if (dkind === "combo") {
    const logic = (input as { logic?: unknown }).logic;
    if (logic !== "AND" && logic !== "OR") {
      return { ok: false, error: "invalid_field" };
    }
    const a = parseSingleSpec((input as { a?: unknown }).a);
    if (!a.ok) return { ok: false, error: a.error };
    const b = parseSingleSpec((input as { b?: unknown }).b);
    if (!b.ok) return { ok: false, error: b.error };
    if (a.spec.base === b.spec.base) {
      // 같은 base 페어는 의미 없음 — 거절
      return { ok: false, error: "invalid_field" };
    }
    return {
      ok: true,
      def: { kind: "combo", logic: logic as ComboLogic, a: a.spec, b: b.spec },
    };
  }
  return { ok: false, error: "unknown_kind" };
}

type SingleParseResult =
  | { ok: true; spec: SingleStrategySpec }
  | { ok: false; error: StrategyParseError };

function parseSingleSpec(input: unknown): SingleParseResult {
  if (!isObject(input)) return { ok: false, error: "missing_field" };
  const base = (input as { base?: unknown }).base;
  if (typeof base !== "string" || !BASE_STRATEGY_KEYS.includes(base as BaseStrategyKey)) {
    return { ok: false, error: "unknown_base" };
  }
  const paramsIn = (input as { params?: unknown }).params;
  if (!isObject(paramsIn)) return { ok: false, error: "missing_field" };
  const baseSpec = STRATEGY_SPECS[base as BaseStrategyKey];
  const params: Record<string, number> = {};
  for (const pname of Object.keys(baseSpec.params)) {
    const v = (paramsIn as Record<string, unknown>)[pname];
    if (typeof v === "number" && Number.isFinite(v)) {
      params[pname] = v;
    }
    // missing은 normalizeSingle에서 default로 채워짐
  }
  return { ok: true, spec: { base: base as BaseStrategyKey, params } };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function clipExplanation(s: string): string {
  return s.length > 280 ? s.slice(0, 280) + "…" : s;
}

export function summarizeStrategyAction(a: StrategyAction): string {
  switch (a.kind) {
    case "select_preset":
      return `전략 변경 → ${a.presetKey}`;
    case "select_ticker":
      return `종목 상세 → ${a.code}`;
    case "goto_stock":
      return `종목 페이지로 이동 → ${a.code}`;
    case "create_custom_strategy":
      return `내 전략 추가 → ${a.name ?? describeBriefDef(a.def)}`;
    case "delete_custom_strategy":
      return `내 전략 삭제 → ${a.customId}`;
    case "select_custom_strategy":
      return `내 전략 선택 → ${a.customId}`;
    case "no_action":
      return "변경 없음";
  }
}

function describeBriefDef(d: CustomStrategyDef): string {
  if (d.kind === "single") {
    const p = d.spec.params;
    if (d.spec.base === "rsi_reversal") return `RSI(${p.rsi_period}) OS${p.oversold}`;
    if (d.spec.base === "stochastic") return `Stoch(${p.stoch_period}) OS${p.oversold}`;
    return `GC ${p.fast_period}/${p.slow_period}`;
  }
  return `${describeBriefDef({ kind: "single", spec: d.a })} ${d.logic} ${describeBriefDef(
    { kind: "single", spec: d.b },
  )}`;
}

export function buildStrategyActionGuide(
  nonce: string,
  presetKeys: readonly string[],
  customStrategies: ReadonlyArray<{ id: string; name: string }> = [],
  customSlotsRemaining: number = 3,
): string {
  const customList =
    customStrategies.length > 0
      ? customStrategies.map((c) => `${c.id} → ${c.name}`).join(", ")
      : "(없음)";
  const rsi = STRATEGY_SPECS.rsi_reversal.params;
  const stoch = STRATEGY_SPECS.stochastic.params;
  const gc = STRATEGY_SPECS.golden_cross.params;
  return [
    "[전략 학습 액션 envelope]",
    "본문 답변 후 마지막 줄에 정확히 하나의 액션 마커를 출력한다 (선택).",
    `형식: <<<ACTION:${nonce}>>>{단일 JSON}<<<END:${nonce}>>>`,
    "",
    "JSON 스키마(엄격, 다음 중 하나):",
    `  { "kind": "select_preset", "presetKey": "<키>", "explanation": "..." }`,
    `  { "kind": "select_ticker", "code": "6자리", "presetKey": "<키>", "explanation": "..." }`,
    `  { "kind": "goto_stock", "code": "6자리", "explanation": "..." }`,
    `  { "kind": "create_custom_strategy", "def": <DEF>, "name": "옵션", "explanation": "..." }`,
    `  { "kind": "delete_custom_strategy", "customId": "cs_xxx", "explanation": "..." }`,
    `  { "kind": "select_custom_strategy", "customId": "cs_xxx", "explanation": "..." }`,
    `  { "kind": "no_action", "explanation": "..." }`,
    "",
    "<DEF> 형식 (사용자 정의 전략):",
    `  단일: { "kind": "single", "spec": { "base": "<base>", "params": { ... } } }`,
    `  결합: { "kind": "combo", "logic": "AND"|"OR", "a": <SPEC>, "b": <SPEC> }`,
    "",
    "지원 base + 파라미터 후보값(슬라이더가 자동 스냅, 자유 값 OK):",
    `  rsi_reversal: rsi_period {${rsi.rsi_period.values.join(",")}}, oversold {${rsi.oversold.values.join(",")}}`,
    `  stochastic:   stoch_period {${stoch.stoch_period.values.join(",")}}, oversold {${stoch.oversold.values.join(",")}}`,
    `  golden_cross: fast_period {${gc.fast_period.values.join(",")}}, slow_period {${gc.slow_period.values.join(",")}} (fast<slow)`,
    "",
    `현재 사용자 커스텀 전략: ${customList}`,
    `남은 추가 슬롯: ${customSlotsRemaining}/3 (서비스 자원 제한으로 최대 3개)`,
    "",
    "엄수:",
    `- 지원 preset key: ${presetKeys.join(", ")}.`,
    "- code는 50종목 universe 6자리만.",
    "- 사용자가 \"내 전략 만들어\" / \"RSI 14 OS25로 추가\" 같은 의도면 create_custom_strategy.",
    "- combo 두 base는 서로 달라야 (같은 base 페어 X).",
    "- delete/select_custom_strategy의 customId는 위 \"현재 사용자 커스텀 전략\" id만.",
    "- 최대 3개 도달 시 추가 거절. 사용자에게 슬롯이 가득 찼다고 안내.",
    "- JSON 외 텍스트는 마커 안에 절대 X (코드펜스 X, 주석 X).",
    "- 마커는 반드시 <<<END:${nonce}>>>로 닫아야 한다.",
  ].join("\n");
}
