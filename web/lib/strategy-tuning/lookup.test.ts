/**
 * 그리드 lookup 단위 테스트.
 *
 * TDD 정신: 사용자 입력 → 그리드 스냅 → key 변환의 정합성. 같은 의미 spec이
 * 두 가지 key로 파편화되지 않게 보장.
 */

import { describe, expect, it } from "vitest";
import {
  customKey,
  describeDef,
  enumerateAllCombos,
  enumerateAllSingles,
  normalizeDef,
  normalizeSingle,
  singleKey,
  snapToGrid,
} from "./lookup";
import { STRATEGY_SPECS, type CustomStrategyDef } from "./spec";

describe("snapToGrid", () => {
  it("returns nearest candidate value", () => {
    const spec = STRATEGY_SPECS.rsi_reversal.params.rsi_period;
    expect(spec.values).toEqual([7, 14, 21]);
    expect(snapToGrid(spec, 7)).toBe(7);
    expect(snapToGrid(spec, 13)).toBe(14);
    expect(snapToGrid(spec, 17)).toBe(14);
    expect(snapToGrid(spec, 20)).toBe(21);
    expect(snapToGrid(spec, 100)).toBe(21);
  });

  it("ties: prefers earlier value (stable)", () => {
    const spec = STRATEGY_SPECS.rsi_reversal.params.oversold;
    // [25, 30, 35], midpoint 27.5 → 25 (앞쪽 우선)
    expect(snapToGrid(spec, 27.5)).toBe(25);
  });
});

describe("normalizeSingle", () => {
  it("RSI: defaults filled when params missing", () => {
    const norm = normalizeSingle({ base: "rsi_reversal", params: {} });
    expect(norm.params.rsi_period).toBe(14);
    expect(norm.params.oversold).toBe(30);
  });

  it("RSI: snaps off-grid period 17 → 14, oversold 27 → 25", () => {
    const norm = normalizeSingle({
      base: "rsi_reversal",
      params: { rsi_period: 17, oversold: 27 },
    });
    expect(norm.params.rsi_period).toBe(14);
    expect(norm.params.oversold).toBe(25);
  });

  it("golden_cross: fast >= slow falls back to safe pair", () => {
    const norm = normalizeSingle({
      base: "golden_cross",
      params: { fast_period: 50, slow_period: 50 },
    });
    expect(norm.params.fast_period).toBeLessThan(norm.params.slow_period);
  });

  it("golden_cross: 50/200 stays 50/200", () => {
    const norm = normalizeSingle({
      base: "golden_cross",
      params: { fast_period: 50, slow_period: 200 },
    });
    expect(norm.params.fast_period).toBe(50);
    expect(norm.params.slow_period).toBe(200);
  });
});

describe("singleKey + customKey: stability across param order", () => {
  it("singleKey: same spec, different param insertion order → same key", () => {
    const k1 = singleKey({
      base: "rsi_reversal",
      params: { rsi_period: 14, oversold: 30 },
    });
    const k2 = singleKey({
      base: "rsi_reversal",
      params: { oversold: 30, rsi_period: 14 },
    });
    expect(k1).toBe(k2);
  });

  it("combo key: a/b swap → same key (logic preserved)", () => {
    const a = { base: "rsi_reversal" as const, params: { rsi_period: 14, oversold: 30 } };
    const b = {
      base: "stochastic" as const,
      params: { stoch_period: 14, oversold: 20 },
    };
    const k1 = customKey({ kind: "combo", logic: "AND", a, b });
    const k2 = customKey({ kind: "combo", logic: "AND", a: b, b: a });
    expect(k1).toBe(k2);
  });

  it("combo key: AND vs OR distinct", () => {
    const a = { base: "rsi_reversal" as const, params: { rsi_period: 14, oversold: 30 } };
    const b = {
      base: "stochastic" as const,
      params: { stoch_period: 14, oversold: 20 },
    };
    expect(customKey({ kind: "combo", logic: "AND", a, b })).not.toBe(
      customKey({ kind: "combo", logic: "OR", a, b }),
    );
  });
});

describe("normalizeDef", () => {
  it("single: snaps off-grid", () => {
    const def: CustomStrategyDef = {
      kind: "single",
      spec: { base: "rsi_reversal", params: { rsi_period: 100, oversold: 99 } },
    };
    const n = normalizeDef(def);
    if (n.kind !== "single") throw new Error("kind drift");
    expect(n.spec.params.rsi_period).toBe(21);
    expect(n.spec.params.oversold).toBe(35);
  });

  it("combo: both snapped + logic preserved", () => {
    const def: CustomStrategyDef = {
      kind: "combo",
      logic: "OR",
      a: { base: "rsi_reversal", params: { rsi_period: 8, oversold: 24 } },
      b: { base: "stochastic", params: { stoch_period: 10, oversold: 16 } },
    };
    const n = normalizeDef(def);
    if (n.kind !== "combo") throw new Error("kind drift");
    expect(n.logic).toBe("OR");
    expect(n.a.params.rsi_period).toBe(7);
    expect(n.a.params.oversold).toBe(25);
    expect(n.b.params.stoch_period).toBe(9);
    expect(n.b.params.oversold).toBe(15);
  });
});

describe("describeDef", () => {
  it("RSI single", () => {
    expect(
      describeDef({
        kind: "single",
        spec: { base: "rsi_reversal", params: { rsi_period: 14, oversold: 25 } },
      }),
    ).toBe("RSI(14) OS25");
  });

  it("Combo AND", () => {
    expect(
      describeDef({
        kind: "combo",
        logic: "AND",
        a: { base: "rsi_reversal", params: { rsi_period: 14, oversold: 30 } },
        b: { base: "stochastic", params: { stoch_period: 14, oversold: 20 } },
      }),
    ).toBe("RSI(14) OS30 AND Stoch(14) OS20");
  });

  it("Golden cross single", () => {
    expect(
      describeDef({
        kind: "single",
        spec: { base: "golden_cross", params: { fast_period: 20, slow_period: 100 } },
      }),
    ).toBe("GC 20/100");
  });
});

describe("enumerateAllSingles", () => {
  it("RSI: 3*3 = 9 combos", () => {
    const all = enumerateAllSingles().filter((s) => s.base === "rsi_reversal");
    expect(all.length).toBe(9);
  });

  it("Stochastic: 3*3 = 9 combos", () => {
    const all = enumerateAllSingles().filter((s) => s.base === "stochastic");
    expect(all.length).toBe(9);
  });

  it("Golden cross: only fast<slow pairs", () => {
    const all = enumerateAllSingles().filter((s) => s.base === "golden_cross");
    expect(all.length).toBe(4); // 20/100, 20/200, 50/100, 50/200
    for (const s of all) {
      expect(s.params.fast_period).toBeLessThan(s.params.slow_period);
    }
  });

  it("All keys unique (no duplicate spec)", () => {
    const all = enumerateAllSingles();
    const keys = all.map((s) => singleKey(s));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("enumerateAllCombos", () => {
  it("3 base pairs * 2 logic = 6", () => {
    expect(enumerateAllCombos().length).toBe(6);
  });

  it("All combo keys unique", () => {
    const all = enumerateAllCombos();
    const keys = all.map((c) =>
      customKey({ kind: "combo", logic: c.logic, a: c.a, b: c.b }),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});
