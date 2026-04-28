/**
 * toolPlan — ROUTING.md §7 의도 → 도구·위젯 매핑.
 *
 * 입력: 의도 + 슬롯 → 출력: ToolCall[] + WidgetPlanItem[] + DisclaimerTrigger[].
 *
 * 검증 규칙 R-1 ~ R-8 (§8) 및 면책 트리거 (§10) 본 함수에서 일괄 적용.
 *
 * 본 모듈은 도구를 "실행"하지 않는다. 호출 그래프(DAG)만 생성. 실행은 후속 단계.
 */

import type {
  DisclaimerTrigger,
  Intent,
  Slots,
  ToolCall,
  WidgetPlanItem,
} from "./types";

const MAX_WIDGETS = 5; // R-1
const MAX_TICKERS_FOR_COMPARE = 5; // T-Compare5 면책 트리거

export type ToolPlan = {
  tool_calls: ToolCall[];
  widget_plan: WidgetPlanItem[];
  disclaimer_required: boolean;
  disclaimer_triggers: DisclaimerTrigger[];
};

function buildI1(slots: Slots): ToolPlan {
  const ticker = slots.tickers[0];
  const period = slots.period ?? "3M";
  const calls: ToolCall[] = [
    {
      call_id: "c1",
      name: "getTickerMetadata",
      args: { query: ticker },
      depends_on: [],
    },
    {
      call_id: "c2",
      name: "getOhlcv",
      args: { period },
      depends_on: ["c1"],
      input_from: { tickers: "c1.code" },
    },
    {
      call_id: "c3",
      name: "calcIndicator",
      args: { metric: slots.metric, period },
      depends_on: ["c2"],
      input_from: { ohlcv: "c2" },
    },
    {
      call_id: "c4",
      name: "getOhlcv",
      args: { tickers: "*", period },
      depends_on: ["c1"],
    },
  ];
  const widgets: WidgetPlanItem[] = [
    { widget_id: "A1", uses: ["c2"] },
    { widget_id: "A2", uses: ["c3"] },
    { widget_id: "A3", uses: ["c3"] },
    { widget_id: "A7", uses: ["c4"] },
    { widget_id: "A9" },
  ];
  // I1 + RSI/MACD/MOMENTUM_60D 중 하나 → SNAPSHOT 면책
  const triggers: DisclaimerTrigger[] = [];
  const snapMetrics = new Set(["RSI", "MACD", "MOMENTUM_60D"]);
  if (slots.metric.some((m) => snapMetrics.has(m))) triggers.push("SNAPSHOT");
  return wrap(calls, widgets, triggers);
}

function buildI2(slots: Slots): ToolPlan {
  const period = slots.period ?? "1Y";
  const metric = slots.metric[0] ?? "SHARPE";
  const topN = slots.top_n ?? 5;
  const calls: ToolCall[] = [
    {
      call_id: "c1",
      name: "getStrategyRanking",
      args: { metric, topN, direction: slots.direction },
      depends_on: [],
    },
    {
      call_id: "c2",
      name: "runBacktest",
      args: { period },
      depends_on: ["c1"],
      input_from: { strategies: "c1.top3_ids" },
    },
  ];
  const widgets: WidgetPlanItem[] = [
    { widget_id: "A5", uses: ["c1"] },
    { widget_id: "A8", uses: ["c2"] },
    { widget_id: "W5", uses: ["c2"] },
    { widget_id: "A9" },
  ];
  return wrap(calls, widgets, []);
}

function buildI3(slots: Slots): ToolPlan {
  const period = slots.period ?? "1W";

  // 사용자 명시 톱N → §14 V-R10 plan: {c1=index, c2=ranking} + W1·A5·A9
  // (heatmap·findOutliers 제외 — ranking 의도가 명시적이므로 시장 일반 sweep 불필요)
  if (slots.top_n != null) {
    const calls: ToolCall[] = [
      {
        call_id: "c1",
        name: "getMarketIndex",
        args: { period },
        depends_on: [],
      },
      {
        call_id: "c2",
        name: "calcIndicator",
        args: {
          tickers: "*",
          metric: ["RETURN"],
          period,
          topN: slots.top_n,
          direction: slots.direction,
        },
        depends_on: [],
      },
    ];
    const widgets: WidgetPlanItem[] = [
      { widget_id: "W1", uses: ["c1"] },
      { widget_id: "A5", uses: ["c2"] },
      { widget_id: "A9" },
    ];
    return wrap(calls, widgets, []);
  }

  // 일반 시장 overview: index + heatmap + outliers
  const calls: ToolCall[] = [
    {
      call_id: "c1",
      name: "getMarketIndex",
      args: { period },
      depends_on: [],
    },
    {
      call_id: "c2",
      name: "getSectorHeatmap",
      args: { period },
      depends_on: [],
    },
    {
      call_id: "c3",
      name: "findOutliers",
      args: { scope: "universe", metric: "RETURN", period },
      depends_on: [],
    },
  ];
  const widgets: WidgetPlanItem[] = [
    { widget_id: "W1", uses: ["c1"] },
    { widget_id: "W2", uses: ["c2"] },
    { widget_id: "A5", uses: ["c3"] },
    { widget_id: "A9" },
  ];

  // 사용자가 특정 종목을 멘션했을 때 A1 추가 (ROUTING §7 I3 마지막 줄).
  // R-1 (위젯 ≤5) 만족 위해 W2(섹터 히트맵) 자리를 A1로 swap — 종목 차트가 더 직접 응답.
  if (slots.tickers.length > 0) {
    calls.push({
      call_id: "c4",
      name: "getOhlcv",
      args: { tickers: slots.tickers, period },
      depends_on: [],
    });
    // W2 → A1 교체. 위젯 수는 4 그대로.
    const idx = widgets.findIndex((w) => w.widget_id === "W2");
    if (idx >= 0) {
      widgets[idx] = { widget_id: "A1", uses: ["c4"] };
    }
  }

  return wrap(calls, widgets, []);
}

function buildI4(slots: Slots): ToolPlan {
  const period = slots.period ?? "3M";
  const calls: ToolCall[] = [
    {
      call_id: "c1",
      name: "getOhlcv",
      args: { tickers: slots.tickers, period },
      depends_on: [],
    },
    {
      call_id: "c2",
      name: "calcIndicator",
      args: { metric: slots.metric, period },
      depends_on: ["c1"],
      input_from: { ohlcv: "c1" },
    },
    {
      call_id: "c3",
      name: "getCorrelation",
      args: { period },
      depends_on: ["c1"],
      input_from: { ohlcv: "c1" },
    },
    {
      call_id: "c4",
      name: "findOutliers",
      args: {
        scope: "portfolio",
        metric: "MDD",
        period,
        tickers: slots.tickers,
      },
      depends_on: ["c2"],
    },
  ];
  const widgets: WidgetPlanItem[] = [
    { widget_id: "A3", uses: ["c2"] },
    { widget_id: "A6", uses: ["c3"] },
    { widget_id: "A4", uses: ["c4"] },
    { widget_id: "A9" },
  ];
  return wrap(calls, widgets, []);
}

function buildI5(slots: Slots): ToolPlan {
  const period = slots.period ?? "3M";
  const calls: ToolCall[] = [
    {
      call_id: "c1",
      name: "getOhlcv",
      args: { tickers: slots.tickers, period },
      depends_on: [],
    },
    {
      call_id: "c2",
      name: "calcIndicator",
      args: { metric: slots.metric, period },
      depends_on: ["c1"],
      input_from: { ohlcv: "c1" },
    },
  ];
  const widgets: WidgetPlanItem[] = [
    { widget_id: "A1", uses: ["c1"] },
    { widget_id: "A2", uses: ["c2"] },
    { widget_id: "A9" },
  ];
  return wrap(calls, widgets, ["I5_TIMING", "SNAPSHOT"]);
}

function buildI6(slots: Slots): ToolPlan {
  const period = slots.period ?? "3M";
  const triggers: DisclaimerTrigger[] = [];
  if (slots.compare_type === "stock") {
    if (slots.tickers.length > MAX_TICKERS_FOR_COMPARE) {
      triggers.push("TOO_MANY_TICKERS");
    }
    const calls: ToolCall[] = [
      {
        call_id: "c1",
        name: "getTickerMetadata",
        args: { tickers: slots.tickers },
        depends_on: [],
      },
      {
        call_id: "c2",
        name: "getOhlcv",
        args: { tickers: slots.tickers, period },
        depends_on: ["c1"],
      },
      {
        call_id: "c3",
        name: "calcIndicator",
        args: { tickers: slots.tickers, metric: slots.metric, period },
        depends_on: ["c2"],
        input_from: { ohlcv: "c2" },
      },
    ];
    const widgets: WidgetPlanItem[] = [
      { widget_id: "A4", uses: ["c3"] },
      { widget_id: "A1", uses: ["c2"] },
      { widget_id: "A9" },
    ];
    return wrap(calls, widgets, triggers);
  }
  if (slots.compare_type === "strategy") {
    const calls: ToolCall[] = [
      {
        call_id: "c1",
        name: "runBacktest",
        args: { strategies: slots.strategies, period },
        depends_on: [],
      },
    ];
    const widgets: WidgetPlanItem[] = [
      { widget_id: "A4", uses: ["c1"] },
      { widget_id: "A8", uses: ["c1"] },
      { widget_id: "W5", uses: ["c1"] },
      { widget_id: "A9" },
    ];
    return wrap(calls, widgets, triggers);
  }
  if (slots.compare_type === "sector") {
    triggers.push("SECTOR_COMPARE");
    const metric = slots.metric[0] ?? "RETURN";
    const calls: ToolCall[] = [
      {
        call_id: "c1",
        name: "getSectorAggregate",
        args: { period, metric },
        depends_on: [],
      },
      {
        call_id: "c2",
        name: "getSectorHeatmap",
        args: { period },
        depends_on: [],
      },
    ];
    const widgets: WidgetPlanItem[] = [
      { widget_id: "A4", uses: ["c2"] },
      { widget_id: "A5", uses: ["c1"] },
      { widget_id: "A9" },
    ];
    return wrap(calls, widgets, triggers);
  }
  // compare_type 결정 실패 → 안내만
  return wrap([], [{ widget_id: "A9" }], []);
}

function buildI7(): ToolPlan {
  return wrap([], [{ widget_id: "A9" }], ["I7_OUT_OF_SCOPE"]);
}

/** 공통 마무리: 면책 트리거 자동 추가 + R-1 검증 + R-7 중복 검사. */
function wrap(
  calls: ToolCall[],
  widgets: WidgetPlanItem[],
  triggers: DisclaimerTrigger[],
): ToolPlan {
  if (widgets.length > MAX_WIDGETS) {
    throw new Error(
      `R-1 violation: widget count ${widgets.length} > ${MAX_WIDGETS}`,
    );
  }
  // R-7: 동일 위젯 유형 중복 금지
  const seen = new Set<string>();
  for (const w of widgets) {
    if (seen.has(w.widget_id)) {
      throw new Error(`R-7 violation: duplicate widget ${w.widget_id}`);
    }
    seen.add(w.widget_id);
  }
  // R-2: A9 항상 포함
  if (!seen.has("A9")) {
    throw new Error("R-2 violation: A9 must be included");
  }
  // R-8: A9 외 모든 위젯은 uses 배열 비어있지 않아야 함
  for (const w of widgets) {
    if (w.widget_id === "A9") continue;
    if (!w.uses || w.uses.length === 0) {
      throw new Error(`R-8 violation: widget ${w.widget_id} has no tool reference`);
    }
  }
  return {
    tool_calls: calls,
    widget_plan: widgets,
    disclaimer_required: triggers.length > 0,
    disclaimer_triggers: triggers,
  };
}

export function buildToolPlan(intent: Intent, slots: Slots): ToolPlan {
  let plan: ToolPlan;
  switch (intent) {
    case "I1":
      plan = buildI1(slots);
      break;
    case "I2":
      plan = buildI2(slots);
      break;
    case "I3":
      plan = buildI3(slots);
      break;
    case "I4":
      plan = buildI4(slots);
      break;
    case "I5":
      plan = buildI5(slots);
      break;
    case "I6":
      plan = buildI6(slots);
      break;
    case "I7":
      plan = buildI7();
      break;
  }
  // 추가 면책: R-6 부분 적용 (rejected_tickers 존재)
  if (slots.rejected_tickers.length > 0) {
    plan = pushTrigger(plan, "PARTIAL_UNIVERSE_REJECT");
  }
  return plan;
}

function pushTrigger(plan: ToolPlan, t: DisclaimerTrigger): ToolPlan {
  if (plan.disclaimer_triggers.includes(t)) return plan;
  return {
    ...plan,
    disclaimer_required: true,
    disclaimer_triggers: [...plan.disclaimer_triggers, t],
  };
}
