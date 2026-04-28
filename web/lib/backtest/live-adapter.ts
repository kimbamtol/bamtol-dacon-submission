/**
 * /backtesting — Web spec → engine StrategyDefinition 변환 어댑터.
 *
 * engine preset(`/strategies/presets/{key}`) 의 definition을 한 번 fetch해 캐시하고,
 * 사용자 입력(`SingleStrategySpec.params`)으로 정의를 patch한다.
 *
 * ★ Codex 1R 함정: RSI/Stoch preset의 entry/exit `right`가 placeholder가 아니라
 * 상수 (30.0, 70.0, 20.0, 80.0). user_overrides로 oversold만 보내도 condition은
 * default로 남는다. 따라서 web에서 definition.entry.right / exit.right 를 직접 patch.
 *
 * Phase 1: combo (AND/OR) 미지원 — UI에서 차단.
 */

import type { BaseStrategyKey, SingleStrategySpec } from "@/lib/strategy-tuning/spec";

const ENGINE_BASE = process.env.STOCKNOTE_ENGINE_URL ?? "http://127.0.0.1:8000";

type IndicatorRef = { indicator: string; params: Record<string, unknown> };
type ConditionDef = {
  type: "condition";
  left: IndicatorRef;
  op: string;
  right: number | IndicatorRef;
};
type CompositeConditionDef = {
  type: "composite";
  op: "and" | "or" | "not";
  conditions: (ConditionDef | CompositeConditionDef)[];
};
type AnyCondition = ConditionDef | CompositeConditionDef;

type StrategyDefinition = {
  name: string;
  description_ko: string;
  version: string;
  parameters: { name: string; default: number | string }[];
  entry: AnyCondition;
  exit: AnyCondition;
  initial_capital: number;
  position_sizing: string;
  position_size: number;
  risk: Record<string, unknown>;
  universe: unknown;
};

const presetCache = new Map<string, StrategyDefinition>();

async function fetchPreset(key: string): Promise<StrategyDefinition> {
  const cached = presetCache.get(key);
  if (cached) return structuredClone(cached);
  const res = await fetch(`${ENGINE_BASE}/strategies/presets/${key}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`engine preset fetch failed: ${key} HTTP ${res.status}`);
  }
  const body = (await res.json()) as { key: string; definition: StrategyDefinition };
  presetCache.set(key, body.definition);
  return structuredClone(body.definition);
}

/** RSI/Stoch는 entry.right/exit.right가 상수라 직접 patch. GoldenCross는 indicator ref라 user_overrides로 충분. */
function patchDefinition(
  base: BaseStrategyKey,
  def: StrategyDefinition,
  params: Record<string, number>,
): StrategyDefinition {
  if (base === "rsi_reversal") {
    if (typeof params.oversold === "number" && def.entry.type === "condition") {
      def.entry.right = params.oversold;
    }
    if (typeof params.overbought === "number" && def.exit.type === "condition") {
      def.exit.right = params.overbought;
    }
  } else if (base === "stochastic") {
    if (typeof params.oversold === "number" && def.entry.type === "condition") {
      def.entry.right = params.oversold;
    }
    if (typeof params.overbought === "number" && def.exit.type === "condition") {
      def.exit.right = params.overbought;
    }
  }
  return def;
}

/** Web spec → engine 호출 페이로드 (definition + user_overrides). */
export async function specToEnginePayload(
  spec: SingleStrategySpec,
): Promise<{ definition: StrategyDefinition; user_overrides: Record<string, number> }> {
  const def = await fetchPreset(spec.base);
  const patched = patchDefinition(spec.base, def, spec.params);
  // user_overrides도 전달 (parameters 치환용 — period 등에 사용).
  // engine은 placeholder("$name")만 치환하므로 상수 right와는 별개로 안전.
  return { definition: patched, user_overrides: { ...spec.params } };
}

/**
 * strategy lookback (시그널 indicator의 최대 기간) — engine warmup 결정용.
 *
 * engine은 BacktestConfig.start_date를 cutoff에 쓰지 않고 price_data 전체를 시뮬.
 * 따라서 web에서 warmup을 정확히 보내야 startDate 이전에 시그널이 안 발생.
 * lookback - 1을 보내면 indicator 첫 값이 정확히 startDate 첫 봉에서 나옴.
 */
export function getStrategyLookback(spec: SingleStrategySpec): number {
  switch (spec.base) {
    case "rsi_reversal":
      return Number(spec.params.rsi_period ?? 14);
    case "stochastic":
      return Number(spec.params.stoch_period ?? 14);
    case "golden_cross":
      return Number(spec.params.slow_period ?? 200);
    default:
      return 30;
  }
}

export function describeSpec(spec: SingleStrategySpec): string {
  const labels: Record<BaseStrategyKey, string> = {
    rsi_reversal: "RSI 과매도 반전",
    stochastic: "스토캐스틱 과매도",
    golden_cross: "골든크로스",
  };
  const parts = Object.entries(spec.params)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
  return `${labels[spec.base]} (${parts})`;
}

export const ENGINE_BASE_URL = ENGINE_BASE;
