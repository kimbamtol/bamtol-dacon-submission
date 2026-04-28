/**
 * 백테스트 사전 계산 결과 타입 (ADR-007 Phase A).
 *
 * StockNote engine의 Pydantic 모델 dump 형태와 1:1 매핑.
 * 출력 위치: lib/backtest/results.json (precompute_backtests.py가 생성).
 */

export type Side = "BUY" | "SELL";

export type Metrics = {
  total_return: number;
  cagr: number;
  max_drawdown: number;
  sharpe_ratio: number;
  sortino_ratio: number;
  win_rate: number;
  profit_loss_ratio: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
};

export type Trade = {
  date: string; // YYYY-MM-DD
  side: Side;
  quantity: number;
  price: number;
  commission: number;
  tax: number;
};

export type EquityPoint = [string, number]; // [date, value]

export type StrategyResult =
  | {
      metrics: Metrics;
      initial_capital: number;
      final_capital: number;
      baseline_return: number;
      strategy_return: number;
      alpha: number;
      equity_curve: EquityPoint[];
      baseline_curve: EquityPoint[];
      trades: Trade[];
    }
  | { error: string };

export type RankingEntry = {
  count: number;
  avg_sharpe: number;
  avg_return: number;
  avg_mdd: number;
  avg_win_rate: number;
  avg_alpha: number;
};

export type StrategyParameter = {
  name: string;
  type: "int" | "float" | "string";
  default: number | string;
  min?: number;
  max?: number;
  label_ko?: string | null;
  description_ko?: string | null;
};

export type PresetMeta = {
  key: string;
  name: string;
  description: string;
  parameters: StrategyParameter[];
  entry?: unknown;
  exit?: unknown;
  risk?: unknown;
};

export type BacktestResultsFile = {
  version: string;
  generated_at: string; // ISO timestamp
  period: string; // "1Y"
  start_date: string;
  end_date: string;
  initial_capital: number;
  commission_rate: number;
  tax_rate: number;
  universe_count: number;
  preset_count: number;
  presets: PresetMeta[];
  ranking: Record<string, RankingEntry>;
  results: Record<string, Record<string, StrategyResult>>; // [presetKey][tickerCode]
};

export function isOk(
  r: StrategyResult,
): r is Exclude<StrategyResult, { error: string }> {
  return r != null && typeof r === "object" && !("error" in r);
}
