import { describe, expect, it } from "vitest";
import type { RoutingResult } from "../routing/types";
import {
  TRIGGER_TEXT,
  computeInsightTriggers,
  splitForToggle,
  type InsightTrigger,
} from "./disclaimers";

function baseResult(over: Partial<RoutingResult> = {}): RoutingResult {
  return {
    intent: "I1",
    intent_source: "llm",
    confidence: 0.9,
    slots: {
      tickers: ["005930"],
      strategies: [],
      period: "3M",
      metric: ["RETURN"],
      compare_type: null,
      cardinality: 1,
      direction: "DESC",
      rejected_tickers: [],
      top_n: null,
    },
    tool_calls: [],
    widget_plan: [{ widget_id: "A1" }, { widget_id: "A9" }],
    disclaimer_required: false,
    disclaimer_triggers: [],
    notices: [],
    question_raw: "삼성전자 어때",
    question_normalized: "삼성전자 어때",
    ...over,
  };
}

describe("computeInsightTriggers", () => {
  it("I5 intent always emits T-I5", () => {
    const r = baseResult({ intent: "I5" });
    const t = computeInsightTriggers(r, {});
    expect(t).toContain("T-I5");
  });

  it("I7 intent always emits T-I7", () => {
    const r = baseResult({ intent: "I7" });
    const t = computeInsightTriggers(r, {});
    expect(t).toContain("T-I7");
  });

  it("I1 + RSI metric emits T-Snapshot", () => {
    const r = baseResult({
      slots: { ...baseResult().slots, metric: ["RSI"] },
    });
    const t = computeInsightTriggers(r, {});
    expect(t).toContain("T-Snapshot");
  });

  it("SHARPE/MDD/VOL metric emits T2", () => {
    const r = baseResult({
      slots: { ...baseResult().slots, metric: ["SHARPE"] },
    });
    expect(computeInsightTriggers(r, {})).toContain("T2");
  });

  it("all rejected tickers emit T9 (no remaining tickers)", () => {
    const r = baseResult({
      slots: {
        ...baseResult().slots,
        tickers: [],
        rejected_tickers: ["BTC"],
      },
    });
    expect(computeInsightTriggers(r, {})).toContain("T9");
  });

  it("partial rejection emits T10", () => {
    const r = baseResult({
      slots: {
        ...baseResult().slots,
        rejected_tickers: ["BTC"],
      },
    });
    const t = computeInsightTriggers(r, {});
    expect(t).toContain("T10");
    expect(t).not.toContain("T9");
  });

  it("tool error emits T-Tool", () => {
    const r = baseResult();
    const t = computeInsightTriggers(r, { c1: { error: "boom" } });
    expect(t).toContain("T-Tool");
  });

  it("not_in_universe item emits T5 (and T-Tool)", () => {
    const r = baseResult();
    const t = computeInsightTriggers(r, {
      c1: { items: [{ ticker: "X", error: "not_in_universe" }] },
    });
    expect(t).toContain("T5");
    expect(t).toContain("T-Tool");
  });

  it("empty findOutliers result emits T6", () => {
    const r = baseResult();
    const t = computeInsightTriggers(r, {
      c1: { scope: "universe", method: "zscore", outliers: [] },
    });
    expect(t).toContain("T6");
  });

  it("metric per-item error emits T-MetricMissing", () => {
    const r = baseResult();
    const t = computeInsightTriggers(r, {
      c1: {
        items: [
          { ticker: "005930", values: { SHARPE: { error: "too_short" } } },
        ],
      },
    });
    expect(t).toContain("T-MetricMissing");
  });

  it("priority ordering — T9 first, T-Tool last", () => {
    const r = baseResult({
      intent: "I7",
      slots: {
        ...baseResult().slots,
        tickers: [],
        rejected_tickers: ["X"],
        metric: ["SHARPE"],
      },
    });
    const t = computeInsightTriggers(r, { c1: { error: "boom" } });
    expect(t[0]).toBe("T9");
    expect(t[t.length - 1]).toBe("T-Tool");
  });

  it("dedupes — same intent doesn't repeat triggers", () => {
    const r = baseResult({ intent: "I5" });
    const t = computeInsightTriggers(r, {});
    const counts = t.reduce<Record<string, number>>((acc, x) => {
      acc[x] = (acc[x] ?? 0) + 1;
      return acc;
    }, {});
    expect(Object.values(counts).every((v) => v === 1)).toBe(true);
  });
});

describe("splitForToggle", () => {
  it("first 3 go to primary; rest hidden", () => {
    const triggers: InsightTrigger[] = [
      "T1",
      "T3",
      "T4",
      "T5",
      "T6",
    ];
    const { primary, hidden } = splitForToggle(triggers);
    expect(primary).toEqual(["T1", "T3", "T4"]);
    expect(hidden).toEqual(["T5", "T6"]);
  });

  it("critical triggers always primary even past 3", () => {
    const triggers: InsightTrigger[] = ["T1", "T3", "T4", "T-I5", "T2"];
    const { primary, hidden } = splitForToggle(triggers);
    expect(primary).toContain("T-I5");
    expect(primary).toContain("T2");
    expect(hidden.length).toBe(0); // 5 all primary (3 normal + 2 critical)
  });

  it("TRIGGER_TEXT covers all 16 IDs", () => {
    const ids: InsightTrigger[] = [
      "T1",
      "T2",
      "T3",
      "T4",
      "T5",
      "T6",
      "T7",
      "T8",
      "T9",
      "T10",
      "T11",
      "T-I5",
      "T-I7",
      "T-Snapshot",
      "T-MetricMissing",
      "T-Tool",
      "T-Compare5",
    ];
    for (const id of ids) {
      expect(TRIGGER_TEXT[id]).toBeTruthy();
      expect(TRIGGER_TEXT[id].length).toBeGreaterThan(0);
    }
  });
});
