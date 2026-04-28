/**
 * strategy-schema parser 테스트.
 *
 * TDD 정신: LLM이 만들어낼 다양한 액션 패턴을 안전하게 파싱하고, 잘못된 입력은
 * 명확한 error code로 거절한다. AI가 자연어 → 커스텀 전략을 잘 만드는지 검증.
 */

import { describe, expect, it } from "vitest";
import {
  parseStrategyAction,
  type StrategyAllowlist,
} from "./strategy-schema";

const NONCE = "abc12345";
const PRESET_KEYS = ["rsi_reversal", "stochastic", "momentum"];
const CODES = ["005930", "000660", "035420"];

const baseAllow: StrategyAllowlist = {
  presetKeys: PRESET_KEYS,
  codes: CODES,
  customStrategies: [],
  customSlotsRemaining: 3,
};

function wrap(json: string, nonce: string = NONCE): string {
  return `짧은 본문.\n<<<ACTION:${nonce}>>>${json}<<<END:${nonce}>>>`;
}

// ─────────────────────────────────────────────────────────
// 기존 액션 (regression — 잘 동작하는지)
// ─────────────────────────────────────────────────────────

describe("기존 액션 regression", () => {
  it("select_preset", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "select_preset",
          presetKey: "stochastic",
          explanation: "스토캐스틱 보겠어요",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
  });

  it("select_preset 동일 컨텍스트 → redundant_action", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "select_preset",
          presetKey: "stochastic",
          explanation: "...",
        }),
      ),
      NONCE,
      { ...baseAllow, currentPresetKey: "stochastic" },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("redundant_action");
  });

  it("select_ticker 6자리 코드 검증", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "select_ticker",
          code: "005930",
          explanation: "삼전",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
  });

  it("select_ticker 잘못된 코드 → invalid_field", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "select_ticker",
          code: "ABC123",
          explanation: "...",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────
// create_custom_strategy — 단일
// ─────────────────────────────────────────────────────────

describe("create_custom_strategy: 단일 전략", () => {
  it("RSI 14/25 정상 추가", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: {
              base: "rsi_reversal",
              params: { rsi_period: 14, oversold: 25 },
            },
          },
          name: "내 RSI 1",
          explanation: "RSI 과매도 임계를 25로 빡빡하게",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
    if (r.ok && r.action.kind === "create_custom_strategy") {
      if (r.action.def.kind !== "single") throw new Error("kind drift");
      expect(r.action.def.spec.params.rsi_period).toBe(14);
      expect(r.action.def.spec.params.oversold).toBe(25);
      expect(r.action.name).toBe("내 RSI 1");
    }
  });

  it("Stochastic 9/15 정상 추가", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: {
              base: "stochastic",
              params: { stoch_period: 9, oversold: 15 },
            },
          },
          explanation: "공격적 단기",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
  });

  it("GoldenCross 20/100 정상", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: {
              base: "golden_cross",
              params: { fast_period: 20, slow_period: 100 },
            },
          },
          explanation: "단기 GC",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
  });

  it("그리드 밖 값 → snap (RSI period 17 → 14, oversold 27 → 25)", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: {
              base: "rsi_reversal",
              params: { rsi_period: 17, oversold: 27 },
            },
          },
          explanation: "...",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
    if (r.ok && r.action.kind === "create_custom_strategy") {
      if (r.action.def.kind !== "single") throw new Error("kind drift");
      expect(r.action.def.spec.params.rsi_period).toBe(14);
      expect(r.action.def.spec.params.oversold).toBe(25);
    }
  });

  it("missing param → default로 채워짐 (Stoch oversold 누락)", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: { base: "stochastic", params: { stoch_period: 14 } },
          },
          explanation: "기본값",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
    if (r.ok && r.action.kind === "create_custom_strategy") {
      if (r.action.def.kind !== "single") throw new Error("kind drift");
      expect(r.action.def.spec.params.oversold).toBe(20); // default
    }
  });

  it("base 잘못 → unknown_base", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: { base: "macd", params: { fast: 12, slow: 26 } },
          },
          explanation: "...",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("unknown_base");
  });

  it("최대 3개 도달 → max_custom_reached", () => {
    const allowFull: StrategyAllowlist = {
      ...baseAllow,
      customSlotsRemaining: 0,
    };
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: {
              base: "rsi_reversal",
              params: { rsi_period: 14, oversold: 30 },
            },
          },
          explanation: "...",
        }),
      ),
      NONCE,
      allowFull,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("max_custom_reached");
  });

  it("동일 spec 중복 → duplicate_custom", () => {
    const allowDup: StrategyAllowlist = {
      ...baseAllow,
      customStrategies: [
        {
          id: "cs_existing",
          name: "기존",
          key: "single::rsi_reversal::oversold=30::rsi_period=14",
        },
      ],
      customSlotsRemaining: 2,
    };
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "single",
            spec: {
              base: "rsi_reversal",
              params: { rsi_period: 14, oversold: 30 },
            },
          },
          explanation: "...",
        }),
      ),
      NONCE,
      allowDup,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("duplicate_custom");
  });
});

// ─────────────────────────────────────────────────────────
// create_custom_strategy — 결합 (AND/OR)
// ─────────────────────────────────────────────────────────

describe("create_custom_strategy: 결합 (AND/OR)", () => {
  it("AND 결합 RSI + Stochastic", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "combo",
            logic: "AND",
            a: {
              base: "rsi_reversal",
              params: { rsi_period: 14, oversold: 30 },
            },
            b: {
              base: "stochastic",
              params: { stoch_period: 14, oversold: 20 },
            },
          },
          name: "이중 과매도 AND",
          explanation: "두 지표 동시 과매도일 때만",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
    if (r.ok && r.action.kind === "create_custom_strategy") {
      if (r.action.def.kind !== "combo") throw new Error("kind drift");
      expect(r.action.def.logic).toBe("AND");
      expect(r.action.def.a.base).toBe("rsi_reversal");
      expect(r.action.def.b.base).toBe("stochastic");
    }
  });

  it("OR 결합 RSI + GC", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "combo",
            logic: "OR",
            a: { base: "rsi_reversal", params: { rsi_period: 14, oversold: 30 } },
            b: {
              base: "golden_cross",
              params: { fast_period: 50, slow_period: 200 },
            },
          },
          explanation: "둘 중 하나만 충족해도",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
  });

  it("같은 base 페어 → invalid_field (의미 없는 결합)", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "combo",
            logic: "AND",
            a: { base: "rsi_reversal", params: { rsi_period: 7, oversold: 25 } },
            b: { base: "rsi_reversal", params: { rsi_period: 21, oversold: 35 } },
          },
          explanation: "...",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("invalid_field");
  });

  it("logic 잘못된 값 → invalid_field", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "create_custom_strategy",
          def: {
            kind: "combo",
            logic: "XOR",
            a: { base: "rsi_reversal", params: { rsi_period: 14, oversold: 30 } },
            b: { base: "stochastic", params: { stoch_period: 14, oversold: 20 } },
          },
          explanation: "...",
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("invalid_field");
  });
});

// ─────────────────────────────────────────────────────────
// delete / select custom
// ─────────────────────────────────────────────────────────

describe("delete_custom_strategy", () => {
  const allowWithCustom: StrategyAllowlist = {
    ...baseAllow,
    customStrategies: [
      { id: "cs_one", name: "전략 1", key: "k1" },
      { id: "cs_two", name: "전략 2", key: "k2" },
    ],
    customSlotsRemaining: 1,
  };

  it("존재하는 id → ok", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "delete_custom_strategy",
          customId: "cs_one",
          explanation: "지움",
        }),
      ),
      NONCE,
      allowWithCustom,
    );
    expect(r.ok).toBe(true);
  });

  it("없는 id → unknown_custom", () => {
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "delete_custom_strategy",
          customId: "cs_ghost",
          explanation: "...",
        }),
      ),
      NONCE,
      allowWithCustom,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("unknown_custom");
  });
});

// ─────────────────────────────────────────────────────────
// 마커 / 형식 견고성
// ─────────────────────────────────────────────────────────

describe("마커 / 형식 견고성", () => {
  it("코드펜스 ```json 으로 wrap된 JSON도 파싱", () => {
    const r = parseStrategyAction(
      `본문\n<<<ACTION:${NONCE}>>>\`\`\`json\n${JSON.stringify({
        kind: "select_preset",
        presetKey: "momentum",
        explanation: "...",
      })}\n\`\`\`<<<END:${NONCE}>>>`,
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
  });

  it("마커 누락 → no_marker", () => {
    const r = parseStrategyAction("그냥 텍스트", NONCE, baseAllow);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("no_marker");
  });

  it("END 누락 → marker_mismatch", () => {
    const r = parseStrategyAction(
      `<<<ACTION:${NONCE}>>>{"kind":"no_action","explanation":"..."}`,
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("marker_mismatch");
  });

  it("invalid JSON → invalid_json", () => {
    const r = parseStrategyAction(
      wrap("{ kind: not_json }"),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("invalid_json");
  });

  it("explanation 280자 초과 → 자동 절단", () => {
    const long = "가".repeat(500);
    const r = parseStrategyAction(
      wrap(
        JSON.stringify({
          kind: "no_action",
          explanation: long,
        }),
      ),
      NONCE,
      baseAllow,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.action.explanation.length).toBeLessThanOrEqual(281);
  });
});
