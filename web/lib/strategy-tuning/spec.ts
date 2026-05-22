/**
 * 사용자 정의 전략 — 그리드 스펙 (단일 source of truth).
 *
 * Codex 추천 (옵션 C): 슬라이더는 정해진 후보값에만 스냅. 자체 백테스트 엔진이
 * 후보값 조합을 사전 계산해 grid.json으로 저장. UI는 lookup만.
 *
 * Python 사전계산 스크립트도 동일한 후보값을 사용해야 한다. precompute_grid.py가
 * 본 파일을 직접 import할 수는 없으므로, 후보값은 양쪽에 미러링한다 (해커톤 시연용).
 *
 * 시연 단계 결정:
 *  - 튜닝 가능 base 전략: 3개 (RSI/Stochastic/GoldenCross)
 *  - 사용자가 만들 수 있는 최대 커스텀 전략: 3개 (서비스 자원 제한 안내)
 *  - 조합 (AND/OR): 2개 base 전략까지 페어 결합
 */

export type BaseStrategyKey = "rsi_reversal" | "stochastic" | "golden_cross";

export type ParamSpec = {
  label: string;
  values: readonly number[];
  default: number;
  unit?: string;
};

export type BaseStrategySpec = {
  key: BaseStrategyKey;
  label: string;
  shortLabel: string;
  description: string;
  params: Record<string, ParamSpec>;
  /** entry/exit condition 설명 (UI 표시용). */
  conditionHint: string;
};

/**
 * 사용자 정의 전략 슬롯 최대 개수 — 서비스 자원 제한 안내에 사용.
 * Cycle 16: 3 → 6 (seed 5개 + 사용자 추가 여유).
 */
export const MAX_CUSTOM_STRATEGIES = 6;

export const STRATEGY_SPECS: Record<BaseStrategyKey, BaseStrategySpec> = {
  rsi_reversal: {
    key: "rsi_reversal",
    label: "RSI 과매도 반전",
    shortLabel: "RSI",
    description:
      "RSI가 과매도 임계 미만이면 매수, 70 초과이면 매도하는 역추세 전략.",
    params: {
      rsi_period: {
        label: "RSI 기간",
        values: [7, 14, 21],
        default: 14,
        unit: "일",
      },
      oversold: {
        label: "과매도 임계",
        values: [25, 30, 35],
        default: 30,
      },
    },
    conditionHint: "진입: RSI < 과매도 임계 / 청산: RSI > 70",
  },
  stochastic: {
    key: "stochastic",
    label: "스토캐스틱 과매도",
    shortLabel: "Stoch",
    description:
      "%K 라인이 과매도 임계 미만이면 매수, 80 초과이면 매도하는 역추세 전략.",
    params: {
      stoch_period: {
        label: "기간",
        values: [9, 14, 19],
        default: 14,
        unit: "일",
      },
      oversold: {
        label: "과매도 임계",
        values: [15, 20, 25],
        default: 20,
      },
    },
    conditionHint: "진입: %K < 과매도 임계 / 청산: %K > 80",
  },
  golden_cross: {
    key: "golden_cross",
    label: "골든크로스",
    shortLabel: "GC",
    description:
      "단기 이동평균이 장기 이동평균을 상향 돌파하면 매수(골든크로스), 하향 돌파하면 매도(데드크로스).",
    params: {
      fast_period: {
        label: "단기 기간",
        values: [20, 50],
        default: 50,
        unit: "일",
      },
      slow_period: {
        label: "장기 기간",
        values: [100, 200],
        default: 200,
        unit: "일",
      },
    },
    conditionHint: "진입: 단기 SMA가 장기 SMA 상향 돌파 / 청산: 하향 돌파",
  },
};

export const BASE_STRATEGY_KEYS: readonly BaseStrategyKey[] = [
  "rsi_reversal",
  "stochastic",
  "golden_cross",
] as const;

export type ComboLogic = "AND" | "OR";

/**
 * 단일 전략 (base + 파라미터 값).
 */
export type SingleStrategySpec = {
  base: BaseStrategyKey;
  params: Record<string, number>;
};

/**
 * 사용자 정의 전략 — 단일 또는 두 base의 AND/OR 결합.
 */
export type CustomStrategyDef =
  | { kind: "single"; spec: SingleStrategySpec }
  | {
      kind: "combo";
      logic: ComboLogic;
      a: SingleStrategySpec;
      b: SingleStrategySpec;
    };

export type CustomStrategy = {
  id: string; // local UUID
  name: string;
  def: CustomStrategyDef;
  createdAt: number;
};
