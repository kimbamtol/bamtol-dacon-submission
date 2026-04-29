/**
 * /backtesting 라이브 백테스트 — 요청/응답 타입.
 *
 * StockNote engine `POST /backtest/run` 의 입력/출력을 dacon-web 측에서 다루는 형식.
 * engine BacktestConfig 기본 상수 (수수료 0.015%, 매도세 0.18%)는
 * `lib/backtest/baseline.ts` 와 공유.
 */

import type { CustomStrategyDef } from "@/lib/strategy-tuning/spec";
import type { Trade, EquityPoint } from "./types";

/** 사용자 입력 — `/backtesting` form. */
export type BacktestRequest = {
  /** universe 50종목 중 1개. */
  code: string;
  /** localStorage `useCustomStrategies` 의 1개. */
  def: CustomStrategyDef;
  /** "YYYY-MM-DD" — 시작일 (해당일 close에 매수 시뮬). */
  startDate: string;
  /** "YYYY-MM-DD" — 종료일 (해당일 close에 매도 시뮬). */
  endDate: string;
  /** 초기 자본 (KRW). */
  initialCapital: number;
};

/**
 * baseline = "시작일 close 매수 → 종료일 close 매도" 단순 1 거래.
 * engine 기본 baseline (시가 매수, 일별 평가)과 정의가 다르므로 web에서 직접 계산.
 */
export type BaselineResult = {
  /** 매수 체결가 (시작일 close). */
  buyPrice: number;
  /** 매도 체결가 (종료일 close). */
  sellPrice: number;
  /** 매수 주수. */
  shares: number;
  /** 매수 amount (= shares × buyPrice, 수수료 별도). */
  buyAmount: number;
  /** 매수 수수료. */
  buyCommission: number;
  /** 매도 수수료. */
  sellCommission: number;
  /** 매도세. */
  sellTax: number;
  /** 매수 후 잔여 현금 (한 주 못 산 잔돈). */
  residualCash: number;
  /** 최종 자본 (매도 수익 + 잔여 현금). */
  finalCapital: number;
  /** 총 수익률 (= (final - initial) / initial). */
  totalReturn: number;
  /** baseline 일별 자본 곡선 (시작 close 매수 후 매일 평가, 종료일은 매도 net 반영). */
  curve: import("./types").EquityPoint[];
};

/** 전략 결과 (engine BacktestResult 에서 web이 쓰는 부분만). */
export type StrategyResult = {
  /** 전략 자본 곡선 [date, value]. */
  equityCurve: EquityPoint[];
  /** 매수/매도 거래 내역. */
  trades: Trade[];
  /** 최종 자본. */
  finalCapital: number;
  /** 총 수익률. */
  totalReturn: number;
  /** 거래 건수 (매수+매도). */
  totalTrades: number;
  /** 승률 (사이클 단위 — engine metrics). */
  winRate: number | null;
  /** MDD. */
  maxDrawdown: number | null;
  /** 샤프 지수. */
  sharpeRatio: number | null;
  /** 리스크 메트릭 (web 후처리, vs KOSPI). */
  risk: import("./risk-metrics").RiskMetrics;
};

/** /api/backtest/run 응답. */
export type BacktestResponse =
  | {
      ok: true;
      assetClass: "korea-equity" | "us-equity" | "fx";
      /** 자산군 통화 (KRW / USD). 모든 KPI/차트 표기에 사용. */
      currency: "KRW" | "USD";
      currencySymbol: string;
      /** 자산군 표시명 (UI 헤더). */
      assetClassLabel: string;
      /** 사용 수수료/세금 라벨 (예: "KIS 0.015% / 매도세 0.18%"). */
      feeLabel: string;
      /** 벤치마크 표시명 (예: "KOSPI 종합지수" / "S&P 500 지수"). */
      benchmarkLabel: string;
      code: string;
      stockName: string;
      startDate: string;
      endDate: string;
      initialCapital: number;
      strategyName: string;
      barsCount: number;
      strategy: StrategyResult;
      baseline: BaselineResult;
      /** 전략 - baseline 차이 (수익률 %p). 양수면 전략 우월. */
      alphaPp: number;
      /** OHLCV close 라인 (가격 차트용, [date, close]). */
      priceLine: { time: string; value: number }[];
      /** 마지막 매수가 종료일까지 미청산이라 web에서 강제 매도했는지. */
      forceLiquidated: boolean;
    }
  | {
      ok: false;
      error: string;
      /** 사용자에게 보여줄 친절한 메시지. */
      userMessage: string;
    };
