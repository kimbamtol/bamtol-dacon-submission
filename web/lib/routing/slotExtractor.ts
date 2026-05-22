/**
 * slotExtractor — ROUTING.md §5.
 *
 * 정규화된 질문에서 period / metric / direction / compare_type / strategies / topN 추출.
 * tickers·rejected_tickers 추출은 universe.ts에 위임.
 *
 * 의도별 기본값 적용 (§5.3) 및 cardinality 검증 (§5.2)은 본 파일의 buildSlots 진입점에서.
 */

import type {
  CompareType,
  Direction,
  Intent,
  Metric,
  Period,
  Slots,
} from "./types";
import { findRejectedTickerCodes, findSectors, findTickers } from "./universe";

// ── period 추출 ─────────────────────────────────────────
/** 자연어 → period enum. 우선순위: 더 명확한(긴) 표현이 먼저. */
const PERIOD_PATTERNS: Array<{ re: RegExp; period: Period }> = [
  { re: /전체|all|올리|올타임/i, period: "ALL" },
  { re: /1\s*년|일년|연간|1y|1\s*yr/i, period: "1Y" },
  { re: /3\s*개월|3\s*달|3m|분기|쿼터/i, period: "3M" },
  { re: /1\s*개월|한\s*달|1\s*달|1m/i, period: "1M" },
  { re: /1\s*주|일주|한\s*주|1\s*week|1w/i, period: "1W" },
  { re: /30\s*일|30d/i, period: "30D" },
];

export function extractPeriod(text: string): Period | null {
  for (const { re, period } of PERIOD_PATTERNS) {
    if (re.test(text)) return period;
  }
  return null;
}

// ── metric 추출 ─────────────────────────────────────────
const METRIC_PATTERNS: Array<{ re: RegExp; metric: Metric }> = [
  { re: /수익률|등락률|return/i, metric: "RETURN" },
  { re: /변동성|vol(?!ume)|stdev|표준편차/i, metric: "VOL" },
  { re: /샤프|sharpe/i, metric: "SHARPE" },
  { re: /mdd|최대낙폭|드로우다운|drawdown/i, metric: "MDD" },
  { re: /rsi/i, metric: "RSI" },
  { re: /macd/i, metric: "MACD" },
  { re: /stoch|스토캐스틱/i, metric: "STOCH" },
  { re: /ma\s*20|이평20|20일\s*이평/i, metric: "MA20" },
  { re: /ma\s*60|이평60|60일\s*이평/i, metric: "MA60" },
  { re: /볼린저|bband|bollinger/i, metric: "BBAND" },
  { re: /cagr|연평균/i, metric: "CAGR" },
  // "모멘텀 전략"은 strategy로 분류되므로 metric에서는 제외 (negative lookahead)
  { re: /모멘텀(?!\s*전략)|momentum(?!\s*strategy)/i, metric: "MOMENTUM_60D" },
  { re: /승률|win[\s_]?rate/i, metric: "WIN_RATE" },
];

export function extractMetrics(text: string): Metric[] {
  const out: Metric[] = [];
  const seen = new Set<Metric>();
  for (const { re, metric } of METRIC_PATTERNS) {
    if (re.test(text) && !seen.has(metric)) {
      seen.add(metric);
      out.push(metric);
    }
  }
  return out;
}

// ── direction 추출 ──────────────────────────────────────
const DIR_DESC_RE = /높은|큰|상위|톱|top|많은|좋은/;
const DIR_ASC_RE = /낮은|작은|하위|적은|안 좋은|나쁜/;

export function extractDirection(text: string): Direction {
  if (DIR_ASC_RE.test(text)) return "ASC";
  if (DIR_DESC_RE.test(text)) return "DESC";
  return "DESC";
}

// ── topN 추출 ───────────────────────────────────────────
/** "톱5", "top 10", "5개", "상위 3" 같은 패턴. */
export function extractTopN(text: string): number | null {
  const patterns = [
    /톱\s*(\d{1,3})/i,
    /top\s*(\d{1,3})/i,
    /상위\s*(\d{1,3})/i,
    /(\d{1,3})\s*개\s*추천/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n >= 1 && n <= 50) return n;
    }
  }
  return null;
}

// ── strategies 추출 (간이) ──────────────────────────────
/**
 * 백테스트 전략명 매칭. MVP 스코프 — 카탈로그가 없을 때를 대비해
 * 핵심 키워드 매칭으로 시작. 백테스트 카탈로그 정식 연동은 후속.
 */
const STRATEGY_PATTERNS: Array<{ re: RegExp; id: string }> = [
  // "모멘텀 전략" 정통 매칭 + 비교 컨텍스트("모멘텀 vs", "모멘텀,") 단독 허용
  { re: /모멘텀(?:\s*전략|\s+vs\b|\s+대\s|\s*,|\s*\/)|momentum\s*strategy/i, id: "momentum" },
  { re: /가치(?:\s*전략|\s+vs\b|\s+대\s|\s*,|\s*\/)|value\s*strategy/i, id: "value" },
  { re: /평균\s*회귀|mean\s*reversion/i, id: "mean_reversion" },
  { re: /변동성\s*돌파|volatility\s*breakout/i, id: "vol_breakout" },
  { re: /이동평균\s*교차|골든\s*크로스|moving\s*average\s*cross/i, id: "ma_cross" },
];

export function extractStrategies(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const { re, id } of STRATEGY_PATTERNS) {
    if (re.test(text) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

// ── compare_type 결정 ──────────────────────────────────
/**
 * I6 compare_type 결정 (§5.2):
 *   - tickers ≥ 2 우세 → stock
 *   - strategies ≥ 2 우세 → strategy
 *   - tickers·strategies 0이고 sectors ≥ 2 → sector
 *   - 그 외 → null
 */
export function decideCompareType(
  tickers: string[],
  strategies: string[],
  sectorCount: number,
): CompareType | null {
  if (tickers.length >= 2 && tickers.length >= strategies.length) return "stock";
  if (strategies.length >= 2) return "strategy";
  if (tickers.length === 0 && strategies.length === 0 && sectorCount >= 2)
    return "sector";
  return null;
}

// ── §5.3 의도별 기본값 ─────────────────────────────────
type DefaultPair = { period: Period; metric: Metric[] };

const DEFAULTS: Record<Intent, DefaultPair | null> = {
  I1: { period: "3M", metric: ["RSI", "MDD", "VOL"] },
  I2: { period: "1Y", metric: ["SHARPE"] },
  I3: { period: "1W", metric: ["RETURN"] },
  I4: { period: "3M", metric: ["MDD", "VOL", "SHARPE"] },
  I5: { period: "3M", metric: ["RSI", "MACD"] },
  I6: null, // compare_type별 분기, applyDefaults에서 처리
  I7: null,
};

const I6_DEFAULTS: Record<CompareType, DefaultPair> = {
  stock: { period: "3M", metric: ["RETURN", "VOL"] },
  strategy: { period: "1Y", metric: ["SHARPE", "MDD"] },
  sector: { period: "1W", metric: ["RETURN"] },
};

/** 추출 결과에 §5.3 기본값을 채워 넣는다. 추출값이 있으면 보존. */
function applyDefaults(
  intent: Intent,
  compareType: CompareType | null,
  period: Period | null,
  metric: Metric[],
): { period: Period | null; metric: Metric[] } {
  let def: DefaultPair | null = DEFAULTS[intent];
  if (intent === "I6" && compareType) def = I6_DEFAULTS[compareType];
  if (!def) return { period, metric };
  return {
    period: period ?? def.period,
    metric: metric.length > 0 ? metric : [...def.metric],
  };
}

// ── buildSlots 진입점 ─────────────────────────────────
export type BuildSlotsResult = {
  slots: Slots;
  /** cardinality 위반 등 라우터가 처리해야 할 안내. */
  notices: string[];
  /**
   * 의도 재분류·차단 신호. 라우터가 이를 보고 최종 의도를 확정한다.
   *  - "I7":   universe 외만 / 진단 대상 없음 → I7 강제
   *  - "I3":   I5인데 ticker 0 (시장 전반 타이밍) → I3 재분류
   *  - "I6":   I1인데 ticker ≥ 2 → I6 재분류
   *  - "BLOCK_A9": cardinality 위반 (I4 ticker<2, I6 cardinality<2 등) → 도구 호출 차단,
   *               A9 단독 안내 위젯으로 응답. ROUTING.md §5.2 + §11 명확화 경로.
   */
  reclassify: "I7" | "I3" | "I6" | "BLOCK_A9" | null;
  reclassifyReason: string | null;
};

export function buildSlots(
  question: string,
  intent: Intent,
): BuildSlotsResult {
  const tickers = findTickers(question);
  const rejected = findRejectedTickerCodes(question);
  const sectors = findSectors(question);
  const period0 = extractPeriod(question);
  const metric0 = extractMetrics(question);
  const direction = extractDirection(question);
  const topN = extractTopN(question);
  const strategies = extractStrategies(question);

  const compareType =
    intent === "I6"
      ? decideCompareType(tickers, strategies, sectors.length)
      : null;

  const { period, metric } = applyDefaults(intent, compareType, period0, metric0);

  const notices: string[] = [];
  let reclassify: BuildSlotsResult["reclassify"] = null;
  let reclassifyReason: string | null = null;

  // ── R-6 universe 외 검사 (intent 무관 적용) ──
  // 사용자가 ticker를 의도(6자리 코드 또는 종목명)했는데 모두 universe 외 →
  // 어떤 intent든 I7 강제. (ROUTING.md §8 R-6: "모든 ticker 후보가 universe 외 → I7로 강제 재분류")
  // I7은 본인이라 제외. ticker 의도가 전혀 없는 케이스(rejected.length === 0)는 R-6 미발동.
  if (tickers.length === 0 && rejected.length > 0 && intent !== "I7") {
    reclassify = "I7";
    reclassifyReason = "all_tickers_out_of_universe";
  }

  // §5.2 cardinality 검증
  if (intent === "I1" && reclassify === null) {
    if (tickers.length === 0) {
      reclassify = "I7";
      reclassifyReason = "no_ticker_for_diagnosis";
    } else if (tickers.length >= 2) {
      reclassify = "I6";
      reclassifyReason = "multiple_tickers_in_i1";
    }
  }

  if (intent === "I4" && reclassify === null) {
    if (tickers.length < 2) {
      reclassify = "BLOCK_A9";
      reclassifyReason = "i4_needs_two_or_more_tickers";
      notices.push("포트폴리오 분석은 최소 2종목이 필요합니다.");
    }
  }

  if (intent === "I5" && reclassify === null) {
    if (tickers.length === 0) {
      // 시장 전반 타이밍 → I3로. ROUTING §5.2.
      reclassify = "I3";
      reclassifyReason = "i5_no_ticker_to_market_overview";
    }
  }

  if (intent === "I6" && reclassify === null) {
    const card =
      compareType === "stock"
        ? tickers.length
        : compareType === "strategy"
          ? strategies.length
          : compareType === "sector"
            ? sectors.length
            : 0;
    if (compareType === null || card < 2) {
      reclassify = "BLOCK_A9";
      reclassifyReason = "i6_invalid_compare_target";
      notices.push("비교에는 2개 이상의 대상이 필요합니다.");
    }
  }

  // R-6 부분 적용: 일부 rejected → 무시 + 안내 (reclassify 아님)
  if (rejected.length > 0 && tickers.length > 0) {
    notices.push(
      `${rejected.length}개 종목은 분석 범위 외(universe)로 제외됨: ${rejected.join(", ")}`,
    );
  }

  // cardinality 산출 — slot 표시값
  const cardinality =
    compareType === "strategy"
      ? strategies.length
      : compareType === "sector"
        ? sectors.length
        : tickers.length;

  const slots: Slots = {
    tickers,
    strategies,
    period,
    metric,
    compare_type: compareType,
    cardinality,
    direction,
    rejected_tickers: rejected,
    top_n: topN,
  };

  return { slots, notices, reclassify, reclassifyReason };
}
