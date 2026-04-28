/**
 * 라우팅 타입 정의 — ROUTING.md §9 출력 스키마 기반.
 *
 * Step 4(도구 계획)까지의 결정 결과를 표현. 실제 도구 실행 결과(Step 5+)는
 * 별도 타입으로 분리한다 (lib/tools/*에 이미 존재).
 */

export type Intent =
  | "I1" // STOCK_DIAGNOSIS
  | "I2" // STRATEGY_RECOMMENDATION
  | "I3" // MARKET_OVERVIEW
  | "I4" // PORTFOLIO_RISK
  | "I5" // TIMING_ADVICE
  | "I6" // COMPARISON
  | "I7"; // OUT_OF_SCOPE

export type IntentSource = "llm" | "keyword" | "rule";

/** ANALYSIS.md §2 / ROUTING.md §5 — period 코드 enum. */
export type Period = "1W" | "1M" | "30D" | "3M" | "1Y" | "ALL";

/** ROUTING.md §6.1 — calcIndicator 지원 13종 metric. */
export type Metric =
  | "RETURN"
  | "VOL"
  | "SHARPE"
  | "MDD"
  | "RSI"
  | "MACD"
  | "STOCH"
  | "MA20"
  | "MA60"
  | "BBAND"
  | "CAGR"
  | "MOMENTUM_60D"
  | "WIN_RATE";

export type CompareType = "stock" | "strategy" | "sector";

export type Direction = "DESC" | "ASC";

export type Slots = {
  tickers: string[]; // KRX 종목 코드 (6자리)
  strategies: string[];
  period: Period | null;
  metric: Metric[]; // 단수도 배열 — I1 종합처럼 다중 지표 케이스 대응
  compare_type: CompareType | null;
  cardinality: number;
  direction: Direction;
  /** universe 외로 판정되어 무시된 ticker (R-6 부분 적용). */
  rejected_tickers: string[];
  /** 사용자 명시 톱N — I3 "최근 N개월 톱N" 같은 케이스. */
  top_n: number | null;
};

export type ToolName =
  | "getTickerMetadata"
  | "getOhlcv"
  | "calcIndicator"
  | "runBacktest"
  | "getStrategyRanking"
  | "getCorrelation"
  | "getSectorHeatmap"
  | "getSectorAggregate"
  | "getMarketIndex"
  | "findOutliers";

export type ToolCall = {
  call_id: string;
  name: ToolName;
  args: Record<string, unknown>;
  depends_on: string[];
  /** 이전 call의 어느 출력을 입력으로 쓰는지 — Step 5 실행 시 substitute. */
  input_from?: Record<string, string>;
};

/** WIDGETS.md — A1~A9 답변 위젯 + W0~W6 기본 위젯. */
export type WidgetId =
  | "W0"
  | "W1"
  | "W2"
  | "W3"
  | "W4"
  | "W5"
  | "W6"
  | "A1"
  | "A2"
  | "A3"
  | "A4"
  | "A5"
  | "A6"
  | "A7"
  | "A8"
  | "A9";

export type WidgetPlanItem = {
  widget_id: WidgetId;
  /** R-8 검증용 — 어느 도구 출력을 참조하는가. A9는 LLM 합성 위젯이라 생략 허용. */
  uses?: string[];
};

/** ROUTING.md §10 면책 트리거 ID. */
export type DisclaimerTrigger =
  | "I5_TIMING"
  | "I7_OUT_OF_SCOPE"
  | "SNAPSHOT"
  | "PARTIAL_UNIVERSE_REJECT"
  | "TOOL_FAILURE"
  | "TOO_MANY_TICKERS"
  | "SECTOR_COMPARE";

/**
 * /api/answer 의 응답 전체. RoutingResult + 도구 실행 결과 + 타이밍.
 * tool_results 키는 ToolCall.call_id, 값은 도구별 결과 또는 `{ error: string }`.
 */
export type AnswerResponse = RoutingResult & {
  tool_results: Record<string, unknown>;
  timings: {
    routing_ms: number;
    execute_ms: number;
    total_ms: number;
  };
};

export type RoutingResult = {
  intent: Intent;
  intent_source: IntentSource;
  confidence: number;
  slots: Slots;
  tool_calls: ToolCall[];
  widget_plan: WidgetPlanItem[];
  disclaimer_required: boolean;
  disclaimer_triggers: DisclaimerTrigger[];
  /** 라우팅 단계에서 발생한 안내·경고 (cardinality 위반 등). */
  notices: string[];
  /** 원본·정규화 질문 (로깅·재현용). */
  question_raw: string;
  question_normalized: string;
};
