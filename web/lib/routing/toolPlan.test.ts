import { describe, expect, it } from "vitest";
import { buildSlots } from "./slotExtractor";
import { buildToolPlan } from "./toolPlan";
import type { Intent } from "./types";

function plan(question: string, intent: Intent) {
  const { slots } = buildSlots(question, intent);
  return { plan: buildToolPlan(intent, slots), slots };
}

describe("toolPlan — I1 STOCK_DIAGNOSIS", () => {
  it("emits c1→c2→c3 + c4 (universe ohlcv)", () => {
    const { plan: p } = plan("삼성전자 어때", "I1");
    expect(p.tool_calls.map((c) => c.name)).toEqual([
      "getTickerMetadata",
      "getOhlcv",
      "calcIndicator",
      "getOhlcv",
    ]);
    expect(p.tool_calls[3].args.tickers).toBe("*");
  });

  it("widgets A1·A2·A3·A7·A9", () => {
    const { plan: p } = plan("삼성전자 어때", "I1");
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual([
      "A1",
      "A2",
      "A3",
      "A7",
      "A9",
    ]);
  });

  it("RSI metric → SNAPSHOT disclaimer", () => {
    const { plan: p } = plan("삼성전자 RSI 어때", "I1");
    expect(p.disclaimer_triggers).toContain("SNAPSHOT");
  });

  it("plain SHARPE metric → no SNAPSHOT", () => {
    const { plan: p } = plan("삼성전자 샤프 어때", "I1");
    expect(p.disclaimer_triggers).not.toContain("SNAPSHOT");
  });
});

describe("toolPlan — I2 STRATEGY_RECOMMENDATION", () => {
  it("emits getStrategyRanking → runBacktest", () => {
    const { plan: p } = plan("좋은 전략 추천", "I2");
    expect(p.tool_calls.map((c) => c.name)).toEqual([
      "getStrategyRanking",
      "runBacktest",
    ]);
  });

  it("widgets A5·A8·W5·A9", () => {
    const { plan: p } = plan("좋은 전략 추천", "I2");
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual([
      "A5",
      "A8",
      "W5",
      "A9",
    ]);
  });

  it("direction=ASC propagated", () => {
    const { plan: p } = plan("변동성 낮은 전략 추천", "I2");
    expect(p.tool_calls[0].args.direction).toBe("ASC");
    expect(p.tool_calls[0].args.metric).toBe("VOL");
  });
});

describe("toolPlan — I3 MARKET_OVERVIEW", () => {
  it("emits 3 parallel calls", () => {
    const { plan: p } = plan("오늘 시장", "I3");
    expect(p.tool_calls.map((c) => c.name).sort()).toEqual([
      "findOutliers",
      "getMarketIndex",
      "getSectorHeatmap",
    ]);
    // 모두 depends_on 비어있음 (병렬)
    expect(p.tool_calls.every((c) => c.depends_on.length === 0)).toBe(true);
  });

  it("widgets W1·W2·A5·A9", () => {
    const { plan: p } = plan("오늘 시장", "I3");
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual([
      "W1",
      "W2",
      "A5",
      "A9",
    ]);
  });

  it("ticker mention → A1 added (W2 swap), getOhlcv c4 emitted", () => {
    const { plan: p } = plan("삼성전자 시장 어떻게 봐", "I3");
    expect(p.tool_calls.some((c) => c.name === "getOhlcv")).toBe(true);
    const ids = p.widget_plan.map((w) => w.widget_id);
    expect(ids).toContain("A1");
    expect(ids).not.toContain("W2");
    expect(p.widget_plan.length).toBeLessThanOrEqual(5);
  });

  it("explicit topN → §14 V-R10 plan: index + ranking, W1·A5·A9 (no heatmap)", () => {
    const { plan: p } = plan("최근 3개월 톱5", "I3");
    expect(p.tool_calls.map((c) => c.name)).toEqual([
      "getMarketIndex",
      "calcIndicator",
    ]);
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual(["W1", "A5", "A9"]);
    const a5 = p.widget_plan.find((w) => w.widget_id === "A5")!;
    expect(a5.uses).toEqual(["c2"]);
  });
});

describe("toolPlan — I4 PORTFOLIO_RISK", () => {
  it("widgets A3·A6·A4·A9", () => {
    const { plan: p } = plan(
      "내 포트폴리오 (삼성전자, SK하이닉스, 셀트리온) 위험해",
      "I4",
    );
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual([
      "A3",
      "A6",
      "A4",
      "A9",
    ]);
  });

  it("findOutliers scope=portfolio", () => {
    const { plan: p } = plan(
      "내 포트폴리오 (삼성전자, SK하이닉스, 셀트리온) 위험해",
      "I4",
    );
    const fo = p.tool_calls.find((c) => c.name === "findOutliers")!;
    expect(fo.args.scope).toBe("portfolio");
  });
});

describe("toolPlan — I5 TIMING_ADVICE (mandatory disclaimer)", () => {
  it("triggers I5_TIMING + SNAPSHOT", () => {
    const { plan: p } = plan("삼성전자 살까", "I5");
    expect(p.disclaimer_required).toBe(true);
    expect(p.disclaimer_triggers).toContain("I5_TIMING");
    expect(p.disclaimer_triggers).toContain("SNAPSHOT");
  });

  it("widgets A1·A2·A9", () => {
    const { plan: p } = plan("삼성전자 살까", "I5");
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual(["A1", "A2", "A9"]);
  });
});

describe("toolPlan — I6 COMPARISON", () => {
  it("compare_type=stock → A4·A1·A9", () => {
    const { plan: p } = plan("삼성전자 vs SK하이닉스", "I6");
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual(["A4", "A1", "A9"]);
  });

  it("compare_type=strategy → runBacktest only", () => {
    const { plan: p } = plan("모멘텀 전략 vs 가치 전략", "I6");
    expect(p.tool_calls.map((c) => c.name)).toEqual(["runBacktest"]);
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual([
      "A4",
      "A8",
      "W5",
      "A9",
    ]);
  });

  it("compare_type=sector → SECTOR_COMPARE disclaimer", () => {
    const { plan: p } = plan("반도체 vs 바이오", "I6");
    expect(p.disclaimer_triggers).toContain("SECTOR_COMPARE");
    expect(p.tool_calls.map((c) => c.name)).toEqual([
      "getSectorAggregate",
      "getSectorHeatmap",
    ]);
  });

  it("stock with >5 tickers → TOO_MANY_TICKERS", () => {
    const { plan: p } = plan(
      "삼성전자 SK하이닉스 셀트리온 NAVER 카카오 LG화학 비교",
      "I6",
    );
    expect(p.disclaimer_triggers).toContain("TOO_MANY_TICKERS");
  });
});

describe("toolPlan — I7 OUT_OF_SCOPE", () => {
  it("only A9 + I7_OUT_OF_SCOPE trigger", () => {
    const { plan: p } = plan("비트코인 살까", "I7");
    expect(p.tool_calls).toEqual([]);
    expect(p.widget_plan.map((w) => w.widget_id)).toEqual(["A9"]);
    expect(p.disclaimer_triggers).toContain("I7_OUT_OF_SCOPE");
  });
});

describe("toolPlan — R rules enforcement", () => {
  it("R-1: ≤5 widgets (everything)", () => {
    const cases: Array<[string, Intent]> = [
      ["삼성전자 어때", "I1"],
      ["좋은 전략", "I2"],
      ["오늘 시장", "I3"],
      ["삼성전자 SK하이닉스 셀트리온 위험해", "I4"],
      ["삼성전자 살까", "I5"],
      ["삼성전자 vs SK하이닉스", "I6"],
      ["비트코인 살까", "I7"],
    ];
    for (const [q, i] of cases) {
      const { plan: p } = plan(q, i);
      expect(p.widget_plan.length).toBeLessThanOrEqual(5);
    }
  });

  it("R-2: every plan contains A9", () => {
    const cases: Array<[string, Intent]> = [
      ["삼성전자 어때", "I1"],
      ["좋은 전략", "I2"],
      ["오늘 시장", "I3"],
      ["삼성전자 SK하이닉스 셀트리온 위험해", "I4"],
      ["삼성전자 살까", "I5"],
      ["삼성전자 vs SK하이닉스", "I6"],
      ["비트코인 살까", "I7"],
    ];
    for (const [q, i] of cases) {
      const { plan: p } = plan(q, i);
      expect(p.widget_plan.some((w) => w.widget_id === "A9")).toBe(true);
    }
  });

  it("R-6: rejected_tickers triggers PARTIAL_UNIVERSE_REJECT", () => {
    const { plan: p } = plan("삼성전자 999999 어때", "I1");
    expect(p.disclaimer_triggers).toContain("PARTIAL_UNIVERSE_REJECT");
  });

  it("R-8: every non-A9 widget has uses", () => {
    const { plan: p } = plan("삼성전자 어때", "I1");
    for (const w of p.widget_plan) {
      if (w.widget_id === "A9") continue;
      expect(w.uses?.length ?? 0).toBeGreaterThan(0);
    }
  });
});
