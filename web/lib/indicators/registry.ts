/**
 * INDICATOR_REGISTRY — 차트 보조지표 카탈로그 (ADR-006 Phase 3).
 *
 * - 사용자 토글 + (Phase 4) 채팅 액션의 `chart_action` allowlist.
 * - LLM hallucinated id 차단: 검증 시 ID set ⊆ INDICATOR_IDS 만 허용.
 *
 * scope:
 *   - "overlay" — 메인 캔들 차트에 같이 그림 (MA20/MA60/BBAND).
 *   - "subpane" — 별도 pane (RSI/MACD/STOCH).
 *
 * lines:
 *   각 라인의 key는 series 결과의 필드 이름과 매칭.
 *   color는 DESIGN.md v4 토큰 또는 차트 전용 팔레트.
 */

import {
  bbandsSeries,
  macdSeries,
  rsiSeries,
  smaPadded,
  stochSeries,
  type Bar,
  type BbandPoint,
  type MacdPoint,
  type StochPoint,
} from "./series";

export type IndicatorId = "MA20" | "MA60" | "RSI" | "MACD" | "STOCH" | "BBAND";

export const INDICATOR_IDS: readonly IndicatorId[] = [
  "MA20",
  "MA60",
  "BBAND",
  "RSI",
  "MACD",
  "STOCH",
];

export type IndicatorScope = "overlay" | "subpane";
export type LineKind = "line" | "histogram";

export type IndicatorLine = {
  key: string;
  label: string;
  color: string;
  kind?: LineKind; // default "line"
  width?: number;
};

export type IndicatorSpec = {
  id: IndicatorId;
  label: string;
  scope: IndicatorScope;
  /** subpane 의 priceFormat. RSI는 0~100, MACD/STOCH는 자동. */
  paneRange?: { min?: number; max?: number };
  lines: readonly IndicatorLine[];
  /**
   * bars → 시점별 값. 길이는 bars.length 와 동일.
   * line.key 가 number 시리즈에 매핑 (overlay·RSI), 또는 객체 시리즈의 필드.
   */
  compute: (bars: readonly Bar[]) => (Record<string, number> | null)[];
};

function unwrapPoint<T extends Record<string, number>>(
  series: (T | null)[],
): (Record<string, number> | null)[] {
  return series as (Record<string, number> | null)[];
}

function singleLine(key: string, series: (number | null)[]) {
  return series.map((v) => (v == null ? null : { [key]: v }));
}

const closeOf = (bars: readonly Bar[]) => bars.map((b) => b.close);

export const INDICATOR_REGISTRY: Readonly<Record<IndicatorId, IndicatorSpec>> = {
  MA20: {
    id: "MA20",
    label: "MA 20",
    scope: "overlay",
    lines: [{ key: "ma", label: "MA20", color: "#4F58B8", width: 1.5 }],
    compute: (bars) => singleLine("ma", smaPadded(closeOf(bars), 20)),
  },
  MA60: {
    id: "MA60",
    label: "MA 60",
    scope: "overlay",
    lines: [{ key: "ma", label: "MA60", color: "#E59B2A", width: 1.5 }],
    compute: (bars) => singleLine("ma", smaPadded(closeOf(bars), 60)),
  },
  BBAND: {
    id: "BBAND",
    label: "Bollinger 20·2",
    scope: "overlay",
    lines: [
      { key: "upper", label: "Upper", color: "#7c8aa8", width: 1 },
      { key: "middle", label: "Middle", color: "#9aa3b8", width: 1 },
      { key: "lower", label: "Lower", color: "#7c8aa8", width: 1 },
    ],
    compute: (bars) => {
      const series: (BbandPoint | null)[] = bbandsSeries(closeOf(bars), 20, 2);
      return unwrapPoint(series);
    },
  },
  RSI: {
    id: "RSI",
    label: "RSI 14",
    scope: "subpane",
    paneRange: { min: 0, max: 100 },
    lines: [{ key: "rsi", label: "RSI", color: "#7B5BB8", width: 1.4 }],
    compute: (bars) => singleLine("rsi", rsiSeries(closeOf(bars), 14)),
  },
  MACD: {
    id: "MACD",
    label: "MACD 12·26·9",
    scope: "subpane",
    lines: [
      { key: "macd", label: "MACD", color: "#1E9E5E", width: 1.3 },
      { key: "signal", label: "Signal", color: "#D33A3A", width: 1.3 },
      { key: "hist", label: "Hist", color: "#94a3b8", kind: "histogram" },
    ],
    compute: (bars) => {
      const series: (MacdPoint | null)[] = macdSeries(closeOf(bars), 12, 26, 9);
      return unwrapPoint(series);
    },
  },
  STOCH: {
    id: "STOCH",
    label: "Stochastic 14·3·3",
    scope: "subpane",
    paneRange: { min: 0, max: 100 },
    lines: [
      { key: "k", label: "%K", color: "#4F58B8", width: 1.3 },
      { key: "d", label: "%D", color: "#E59B2A", width: 1.3 },
    ],
    compute: (bars) => {
      const series: (StochPoint | null)[] = stochSeries(bars, 14, 3, 3);
      return unwrapPoint(series);
    },
  },
};

/** id 가 INDICATOR_REGISTRY 에 등록됐는지. Phase 4 액션 검증에서도 사용. */
export function isIndicatorId(id: string): id is IndicatorId {
  return Object.prototype.hasOwnProperty.call(INDICATOR_REGISTRY, id);
}
