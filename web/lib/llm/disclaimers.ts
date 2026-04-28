/**
 * INSIGHT.md §3 면책 트리거 카탈로그 + 자동 계산.
 *
 * `RoutingResult.disclaimer_triggers`는 ROUTING.md §10 coarse 트리거 7종 (I5_TIMING 등).
 * INSIGHT는 16종 정밀 트리거 (T1~T11, T-I5, T-I7, T-Snapshot, T-MetricMissing, T-Tool, T-Compare5).
 * 본 모듈은 routing trigger + tool_results 동시 검사로 INSIGHT trigger 집합을 계산한다.
 *
 * 우선순위 정렬: §3.3.
 */
import type {
  DisclaimerTrigger as RoutingTrigger,
  Metric,
  RoutingResult,
} from "../routing/types";

/** INSIGHT.md §3.1 — 16개 트리거 ID. */
export type InsightTrigger =
  | "T1" // period 미달
  | "T2" // r_f=0%, 거래비용=0%
  | "T3" // sector 비교
  | "T4" // ALL 기간 데이터 길이 상이 (현재 미사용 — 후속)
  | "T5" // 결측 종목 포함
  | "T6" // findOutliers 0개
  | "T7" // 백테스트 거래 수 < 30 (mock 단계 미사용)
  | "T8" // 분봉 폴백 (현재 미사용)
  | "T9" // universe 외 전체
  | "T10" // universe 외 일부
  | "T11" // W5 풀 N≤2 (현재 미사용)
  | "T-I5"
  | "T-I7"
  | "T-Snapshot"
  | "T-MetricMissing"
  | "T-Tool"
  | "T-Compare5";

/** §3.1 정확 텍스트. 사용자 가시 문구. */
export const TRIGGER_TEXT: Record<InsightTrigger, string> = {
  T1: "데이터 부족 — 요청 기간보다 짧은 거래일 수로 일부 지표 산출 불가.",
  T2:
    "r_f=0% 가정 — 실제 무위험수익(2026-04-26 기준 한국 단기금리 약 2.5~3%, KOFR/CD91 등) 차감 대비 SHARPE가 높게 표시될 수 있음. 거래비용도 0%로 가정.",
  T3:
    "섹터 평균은 50종목 universe 내 동일 가중 집계입니다. 시장 전체 섹터 지수와 차이 가능.",
  T4:
    "비교 종목 간 데이터 시작일이 달라 ALL 기간 비교는 직접 비교에 한계가 있습니다.",
  T5: "일부 종목은 데이터 결측으로 분석에서 제외됨.",
  T6: "이상치 없음 — 분포가 정상이거나 표본 내 분산이 매우 작습니다.",
  T7: "통계 신뢰성 부족 — 거래 수가 30 미만으로 결과 변동성이 큼.",
  T8: "분봉 데이터 부족으로 일봉 기준으로 분석함.",
  T9:
    "본 시스템은 한국 주식 50종목 universe에 한정됩니다. 분석 범위 외 자산은 다루지 않습니다.",
  T10: "일부 종목은 분석 범위 외로 제외됨.",
  T11: "비교 풀이 작아 상대 위치 신뢰도가 낮습니다 — 절대 raw 값을 함께 참조.",
  "T-I5": "본 분석은 투자 자문이 아니며, 2026-04-26 스냅샷 데이터 기준입니다.",
  "T-I7":
    "본 시스템은 투자 자문이 아닌 50종목 universe 분석 도구입니다. 2026-04-26 스냅샷 기준.",
  "T-Snapshot":
    "기술·모멘텀 지표는 2026-04-26 스냅샷 기준이며, 이후 시장 변화는 반영되지 않습니다.",
  "T-MetricMissing":
    "일부 metric은 데이터 부족으로 산출 불가 — 다른 지표만 표시.",
  "T-Tool": "일부 데이터 누락으로 답변 일부 생략.",
  "T-Compare5": "5종목 이내 비교를 권장합니다 — 6개 이상은 가독성 저하.",
};

/** §3.3 우선순위 (작을수록 상위). */
const PRIORITY: Record<InsightTrigger, number> = {
  T9: 1,
  "T-I7": 2,
  "T-I5": 3,
  "T-Snapshot": 4,
  T2: 5,
  T1: 6,
  "T-MetricMissing": 6,
  T5: 7,
  T10: 7,
  T3: 8,
  T4: 9,
  T11: 10,
  T7: 11,
  T6: 12,
  T8: 13,
  "T-Tool": 14,
  "T-Compare5": 15,
};

/** §3.4 critical — 토글에 들어가지 않는다. */
const CRITICAL: ReadonlySet<InsightTrigger> = new Set([
  "T9",
  "T-I7",
  "T-I5",
  "T2",
]);

const SNAPSHOT_METRICS: ReadonlySet<Metric> = new Set([
  "RSI",
  "MACD",
  "MOMENTUM_60D",
]);
const RFREE_METRICS: ReadonlySet<Metric> = new Set(["SHARPE", "MDD", "VOL"]);

/** routing-level → insight-level 직접 매핑. */
function mapRoutingTrigger(t: RoutingTrigger): InsightTrigger {
  switch (t) {
    case "I5_TIMING":
      return "T-I5";
    case "I7_OUT_OF_SCOPE":
      return "T-I7";
    case "SNAPSHOT":
      return "T-Snapshot";
    case "PARTIAL_UNIVERSE_REJECT":
      return "T10";
    case "TOOL_FAILURE":
      return "T-Tool";
    case "TOO_MANY_TICKERS":
      return "T-Compare5";
    case "SECTOR_COMPARE":
      return "T3";
  }
}

/**
 * RoutingResult + 도구 실행 결과를 받아 INSIGHT trigger 집합을 계산한다.
 *
 * 입력:
 *   - result: RoutingResult (intent, slots, disclaimer_triggers)
 *   - tool_results: 실행된 도구 결과 맵 (call_id → result|error)
 * 출력: 우선순위 정렬된 InsightTrigger[]
 */
export function computeInsightTriggers(
  result: RoutingResult,
  tool_results: Record<string, unknown>,
): InsightTrigger[] {
  const set = new Set<InsightTrigger>();

  // 1) routing trigger 매핑
  for (const t of result.disclaimer_triggers) set.add(mapRoutingTrigger(t));

  // 2) intent별 강제 트리거
  if (result.intent === "I1") {
    if (result.slots.metric.some((m) => SNAPSHOT_METRICS.has(m))) {
      set.add("T-Snapshot");
    }
  }
  if (result.intent === "I5") set.add("T-I5");
  if (result.intent === "I7") set.add("T-I7");

  // 3) r_f=0 / 거래비용=0 트리거 (SHARPE·MDD·VOL 사용 시)
  if (result.slots.metric.some((m) => RFREE_METRICS.has(m))) set.add("T2");

  // 4) universe 외 — rejected_tickers 모두면 T9, 일부면 T10
  if (result.slots.rejected_tickers.length > 0) {
    if (result.slots.tickers.length === 0) set.add("T9");
    else set.add("T10");
  }

  // 5) tool_results 검사
  let anyError = false;
  let anyMissingTicker = false;
  for (const [, r] of Object.entries(tool_results)) {
    if (r != null && typeof r === "object") {
      const o = r as Record<string, unknown>;
      if ("error" in o) anyError = true;
      // calcIndicator 결과: items[].error = "not_in_universe"
      if (Array.isArray(o.items)) {
        for (const it of o.items) {
          if (
            it != null &&
            typeof it === "object" &&
            "error" in (it as object)
          ) {
            anyError = true;
            const code = (it as { error?: string }).error;
            if (code === "not_in_universe") anyMissingTicker = true;
          }
          // metric 일부 산출 실패
          if (
            it != null &&
            typeof it === "object" &&
            "values" in (it as object)
          ) {
            const vals = (it as { values?: Record<string, unknown> }).values;
            if (vals) {
              for (const v of Object.values(vals)) {
                if (
                  v != null &&
                  typeof v === "object" &&
                  "error" in (v as object)
                ) {
                  set.add("T-MetricMissing");
                }
              }
            }
          }
        }
      }
      // findOutliers: outliers.length === 0
      if (
        Array.isArray(o.outliers) &&
        (o.outliers as unknown[]).length === 0 &&
        ("scope" in o || "method" in o)
      ) {
        set.add("T6");
      }
    }
  }
  if (anyError) set.add("T-Tool");
  if (anyMissingTicker) set.add("T5");

  // 6) §3.3 우선순위 정렬 + critical은 가장 위
  return [...set].sort((a, b) => PRIORITY[a] - PRIORITY[b]);
}

/**
 * §3.4 토글 분리 — 상위 3개는 직접 노출, 나머지는 토글. critical은 항상 직접.
 *
 * 반환: { primary, hidden } — primary는 정렬 그대로 노출, hidden은 펼침 클릭 시 노출.
 */
export function splitForToggle(triggers: InsightTrigger[]): {
  primary: InsightTrigger[];
  hidden: InsightTrigger[];
} {
  const primary: InsightTrigger[] = [];
  const hidden: InsightTrigger[] = [];
  for (const t of triggers) {
    if (CRITICAL.has(t) || primary.length < 3) primary.push(t);
    else hidden.push(t);
  }
  return { primary, hidden };
}

export const __test = { PRIORITY, CRITICAL, mapRoutingTrigger };
