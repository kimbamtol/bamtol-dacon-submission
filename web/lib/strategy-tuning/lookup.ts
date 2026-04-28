/**
 * 그리드 lookup — 사용자 입력 파라미터를 가장 가까운 후보값으로 스냅하고
 * grid key 문자열로 변환한다.
 *
 * grid key 규칙:
 *  - 단일:        single::<base>::<param>=<v>::<param>=<v>
 *    (param 키 알파벳 정렬)
 *  - 결합:        combo::<logic>::<single A key>::<single B key>
 *    (single A는 base 알파벳 순으로 정렬해 안정화)
 *
 * 정렬을 강제하는 이유 — 같은 의미의 spec이 두 가지 key로 매핑되지 않게.
 */

import {
  BASE_STRATEGY_KEYS,
  STRATEGY_SPECS,
  type BaseStrategyKey,
  type ComboLogic,
  type CustomStrategyDef,
  type ParamSpec,
  type SingleStrategySpec,
} from "./spec";

/** 가장 가까운 그리드 후보값으로 스냅. */
export function snapToGrid(spec: ParamSpec, value: number): number {
  let best = spec.values[0];
  let bestDist = Math.abs(value - best);
  for (const v of spec.values) {
    const d = Math.abs(value - v);
    if (d < bestDist) {
      best = v;
      bestDist = d;
    }
  }
  return best;
}

/** SingleStrategySpec의 모든 파라미터를 그리드값으로 정규화. */
export function normalizeSingle(s: SingleStrategySpec): SingleStrategySpec {
  const baseSpec = STRATEGY_SPECS[s.base];
  const out: Record<string, number> = {};
  for (const [pname, pspec] of Object.entries(baseSpec.params)) {
    const incoming = s.params[pname];
    const v = typeof incoming === "number" ? incoming : pspec.default;
    out[pname] = snapToGrid(pspec, v);
  }
  // golden_cross: fast<slow 보장
  if (s.base === "golden_cross") {
    if (out.fast_period >= out.slow_period) {
      const fastVals = STRATEGY_SPECS.golden_cross.params.fast_period.values;
      const slowVals = STRATEGY_SPECS.golden_cross.params.slow_period.values;
      // 가장 작은 fast + 가장 큰 slow로 fallback
      out.fast_period = fastVals[0];
      out.slow_period = slowVals[slowVals.length - 1];
    }
  }
  return { base: s.base, params: out };
}

/** SingleStrategySpec → grid key 문자열. 정규화 후 호출 권장. */
export function singleKey(s: SingleStrategySpec): string {
  const sortedNames = Object.keys(s.params).sort();
  const parts = sortedNames.map((n) => `${n}=${s.params[n]}`);
  return `single::${s.base}::${parts.join("::")}`;
}

/** CustomStrategyDef → grid key. 정규화는 caller가. */
export function customKey(def: CustomStrategyDef): string {
  if (def.kind === "single") return singleKey(def.spec);
  // combo: base 알파벳 순으로 a/b 정렬해 안정화
  const ka = singleKey(def.a);
  const kb = singleKey(def.b);
  const [first, second] = ka < kb ? [ka, kb] : [kb, ka];
  return `combo::${def.logic}::${first}::${second}`;
}

/** CustomStrategyDef를 정규화 (snap + 정렬). */
export function normalizeDef(def: CustomStrategyDef): CustomStrategyDef {
  if (def.kind === "single") {
    return { kind: "single", spec: normalizeSingle(def.spec) };
  }
  return {
    kind: "combo",
    logic: def.logic,
    a: normalizeSingle(def.a),
    b: normalizeSingle(def.b),
  };
}

/** 사람이 읽기 좋은 라벨 ("RSI(14) OS25 + Stoch(14) OS20 [AND]" 등). */
export function describeDef(def: CustomStrategyDef): string {
  if (def.kind === "single") return describeSingle(def.spec);
  return `${describeSingle(def.a)} ${def.logic} ${describeSingle(def.b)}`;
}

function describeSingle(s: SingleStrategySpec): string {
  const spec = STRATEGY_SPECS[s.base];
  switch (s.base) {
    case "rsi_reversal":
      return `RSI(${s.params.rsi_period}) OS${s.params.oversold}`;
    case "stochastic":
      return `Stoch(${s.params.stoch_period}) OS${s.params.oversold}`;
    case "golden_cross":
      return `GC ${s.params.fast_period}/${s.params.slow_period}`;
    default: {
      const _exhaustive: never = s.base;
      return spec.label;
    }
  }
}

/** 모든 base 전략의 모든 단일 조합 (사전계산용 enumerate). */
export function enumerateAllSingles(): SingleStrategySpec[] {
  const out: SingleStrategySpec[] = [];
  for (const base of BASE_STRATEGY_KEYS) {
    const spec = STRATEGY_SPECS[base];
    const pnames = Object.keys(spec.params);
    const valueLists = pnames.map((n) => spec.params[n].values);
    for (const combo of cartesian(valueLists)) {
      const params: Record<string, number> = {};
      pnames.forEach((n, i) => {
        params[n] = combo[i];
      });
      // golden_cross: fast<slow만
      if (base === "golden_cross") {
        if (params.fast_period >= params.slow_period) continue;
      }
      out.push({ base, params });
    }
  }
  return out;
}

function cartesian(lists: readonly (readonly number[])[]): number[][] {
  if (lists.length === 0) return [[]];
  const [first, ...rest] = lists;
  const sub = cartesian(rest);
  const out: number[][] = [];
  for (const v of first) {
    for (const s of sub) {
      out.push([v, ...s]);
    }
  }
  return out;
}

/**
 * combo 페어 enumerate — 두 다른 base 전략의 default 값으로 페어 생성.
 * 사전계산은 default 값 페어만 (조합 폭발 방지). 사용자가 같은 base 페어는
 * 만들 수 없게 UI에서 차단. logic AND/OR 둘 다 사전 계산.
 */
export function enumerateAllCombos(): {
  a: SingleStrategySpec;
  b: SingleStrategySpec;
  logic: ComboLogic;
}[] {
  const out: { a: SingleStrategySpec; b: SingleStrategySpec; logic: ComboLogic }[] =
    [];
  const bases = BASE_STRATEGY_KEYS;
  for (let i = 0; i < bases.length; i++) {
    for (let j = i + 1; j < bases.length; j++) {
      const a: SingleStrategySpec = {
        base: bases[i],
        params: defaultParams(bases[i]),
      };
      const b: SingleStrategySpec = {
        base: bases[j],
        params: defaultParams(bases[j]),
      };
      out.push({ a, b, logic: "AND" });
      out.push({ a, b, logic: "OR" });
    }
  }
  return out;
}

function defaultParams(base: BaseStrategyKey): Record<string, number> {
  const spec = STRATEGY_SPECS[base];
  const out: Record<string, number> = {};
  for (const [n, p] of Object.entries(spec.params)) {
    out[n] = p.default;
  }
  return out;
}
