/**
 * 백테스트 사전 계산 결과 로더 (ADR-007 Phase A).
 *
 * server-only. results.json은 19MB 정도이므로 클라이언트 번들에 포함되지 않게
 * `fs.readFileSync` + 모듈 레벨 캐시로 1회 파싱 후 재사용한다.
 *
 * Next.js 빌드 트레이스가 본 파일을 import하는 server component / API route를
 * 추적해 results.json을 함께 패키징한다 (next.config.ts outputFileTracingIncludes).
 */

import "server-only";
import fs from "node:fs";
import path from "node:path";
import {
  isOk,
  type BacktestResultsFile,
  type PresetMeta,
  type RankingEntry,
  type StrategyResult,
} from "./types";

const RESULTS_PATH = path.join(
  process.cwd(),
  "lib",
  "backtest",
  "results.json",
);

let cached: BacktestResultsFile | null = null;
let cachedMtime = 0;

function load(): BacktestResultsFile {
  try {
    const stat = fs.statSync(RESULTS_PATH);
    if (cached !== null && stat.mtimeMs === cachedMtime) return cached;
    const raw = fs.readFileSync(RESULTS_PATH, "utf-8");
    cached = JSON.parse(raw) as BacktestResultsFile;
    cachedMtime = stat.mtimeMs;
    return cached;
  } catch (e) {
    throw new Error(
      `Failed to load backtest results from ${RESULTS_PATH}: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
}

export type Summary = {
  generated_at: string;
  period: string;
  start_date: string;
  end_date: string;
  initial_capital: number;
  commission_rate: number;
  tax_rate: number;
  universe_count: number;
  preset_count: number;
  presets: PresetMeta[];
  /** preset key → 평균 metrics. */
  ranking: Record<string, RankingEntry>;
};

/** 결과 파일의 메타 + 랭킹 (작음, 단일 페이지 진입에 적합). */
export function getSummary(): Summary {
  const f = load();
  return {
    generated_at: f.generated_at,
    period: f.period,
    start_date: f.start_date,
    end_date: f.end_date,
    initial_capital: f.initial_capital,
    commission_rate: f.commission_rate,
    tax_rate: f.tax_rate,
    universe_count: f.universe_count,
    preset_count: f.preset_count,
    presets: f.presets,
    ranking: f.ranking,
  };
}

/** 특정 preset의 종목별 metrics 표 (50 entries × metric, 100~150KB 추정). */
export function getStrategyTable(presetKey: string): {
  preset: PresetMeta | null;
  rows: Array<{
    code: string;
    metrics: BacktestResultsFile["results"][string][string];
  }>;
} {
  const f = load();
  const preset = f.presets.find((p) => p.key === presetKey) ?? null;
  const byCode = f.results[presetKey] ?? {};
  const rows = Object.entries(byCode).map(([code, metrics]) => ({
    code,
    metrics,
  }));
  // ok 우선 정렬 (sharpe DESC), error는 뒤로.
  rows.sort((a, b) => {
    const am = isOk(a.metrics) ? a.metrics.metrics.sharpe_ratio : -Infinity;
    const bm = isOk(b.metrics) ? b.metrics.metrics.sharpe_ratio : -Infinity;
    return bm - am;
  });
  return { preset, rows };
}

/** 단일 (preset, code) 상세 — equity curve + baseline + trades. */
export function getStrategyDetail(
  presetKey: string,
  code: string,
): StrategyResult | null {
  const f = load();
  const r = f.results[presetKey]?.[code];
  return r ?? null;
}

/** 랭킹 정렬용 — preset 키와 평균 메트릭. */
export function getRankingSorted(
  metric:
    | "avg_sharpe"
    | "avg_return"
    | "avg_alpha"
    | "avg_mdd"
    | "avg_win_rate" = "avg_sharpe",
): Array<{ key: string; preset: PresetMeta | undefined } & RankingEntry> {
  const f = load();
  const entries = Object.entries(f.ranking).map(([key, r]) => ({
    key,
    preset: f.presets.find((p) => p.key === key),
    ...r,
  }));
  entries.sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0));
  return entries;
}
