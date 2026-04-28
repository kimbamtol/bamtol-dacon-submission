/**
 * 그리드 사전계산 결과 loader (server-only).
 *
 * lib/backtest/grid.json은 precompute_grid.py가 생성. 형식:
 *   { version, generated_at, ..., ranking[key]: {avg_*}, results[key][code]: {metrics, alpha, ...} }
 */

import "server-only";
import fs from "node:fs";
import path from "node:path";

export type GridMetrics = {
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

export type GridResult =
  | {
      metrics: GridMetrics;
      initial_capital: number;
      final_capital: number;
      baseline_return: number;
      strategy_return: number;
      alpha: number;
      trade_count: number;
    }
  | { error: string };

export type GridRanking = {
  count: number;
  avg_sharpe?: number;
  avg_return?: number;
  avg_mdd?: number;
  avg_win_rate?: number;
  avg_alpha?: number;
};

export type GridFile = {
  version: string;
  generated_at: string;
  period: string;
  start_date: string;
  end_date: string;
  initial_capital: number;
  commission_rate: number;
  tax_rate: number;
  universe_count: number;
  singles: Array<{ key: string; base: string; params: Record<string, number> }>;
  combos: Array<{ key: string; base_a: string; base_b: string; logic: "AND" | "OR" }>;
  ranking: Record<string, GridRanking>;
  results: Record<string, Record<string, GridResult>>;
};

const GRID_PATH = path.join(process.cwd(), "lib", "backtest", "grid.json");

let cached: GridFile | null = null;
let cachedMtime = 0;

function load(): GridFile | null {
  try {
    const stat = fs.statSync(GRID_PATH);
    if (cached !== null && stat.mtimeMs === cachedMtime) return cached;
    const raw = fs.readFileSync(GRID_PATH, "utf-8");
    cached = JSON.parse(raw) as GridFile;
    cachedMtime = stat.mtimeMs;
    return cached;
  } catch {
    return null; // 그리드 미생성 시 graceful fallback
  }
}

export function isOkResult(
  r: GridResult,
): r is Exclude<GridResult, { error: string }> {
  return r != null && typeof r === "object" && !("error" in r);
}

export function getGridMeta(): GridFile | null {
  return load();
}

export function getGridRanking(key: string): GridRanking | null {
  const f = load();
  if (!f) return null;
  return f.ranking[key] ?? null;
}

export function getGridResult(
  key: string,
  code: string,
): GridResult | null {
  const f = load();
  if (!f) return null;
  return f.results[key]?.[code] ?? null;
}

/** 특정 key의 종목별 결과 표. ranking 정렬용. */
export function getGridTable(
  key: string,
): Array<{ code: string; result: GridResult }> {
  const f = load();
  if (!f) return [];
  const m = f.results[key] ?? {};
  return Object.entries(m).map(([code, result]) => ({ code, result }));
}

/**
 * 모든 grid key → ranking map. 클라이언트 컴포넌트 inline JSON 전달용.
 * 28 entries × ~6 numeric. 무시 가능한 페이로드.
 */
export function getAllGridRankings(): Record<string, GridRanking> {
  const f = load();
  if (!f) return {};
  return f.ranking;
}

/** grid 메타 (key list) — 클라이언트에서 사용 가능 여부 체크용. */
export function getGridKeys(): string[] {
  const f = load();
  if (!f) return [];
  return Object.keys(f.ranking);
}
