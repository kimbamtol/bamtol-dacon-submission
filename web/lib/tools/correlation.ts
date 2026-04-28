/**
 * getCorrelation — ANALYSIS.md §8.3
 *
 * Pearson 상관계수 행렬 (일별 수익률 기준).
 * 데이터 요구: period 일수 ≥ 30 (일별 수익률 ≥ 30개).
 * 검증: §13 V5 대각선 = 1.00 ± 1e−6 (계산 후 assert; hardcode X).
 *
 * Zero-variance 시리즈 처리:
 *   - pearson(s, *)는 NaN 반환 → 해당 ticker의 행/열 모두 NaN
 *   - 상위 응답에 warnings로 ticker 명시 (caller가 UI에서 회색 처리 등)
 */

import { pearson, sampleStdev } from "../metrics/_math";

const MIN_RETURNS = 30;
const V5_TOL = 1e-6;

export type CorrelationResult = {
  period: string;
  tickers: string[];
  matrix: number[][];
  method: "pearson";
  warnings: Array<{ ticker: string; reason: "zero_variance" }>;
};

export function getCorrelation(input: {
  period: string;
  series: Record<string, readonly number[]>;
}): CorrelationResult {
  const tickers = Object.keys(input.series);
  if (tickers.length < 2) {
    throw new Error("getCorrelation needs ≥2 tickers");
  }

  const lengths = tickers.map((t) => input.series[t].length);
  const minLen = Math.min(...lengths);
  if (minLen < MIN_RETURNS) {
    throw new Error(
      `insufficient data: each series needs ≥${MIN_RETURNS} returns, min got ${minLen}`,
    );
  }
  const maxLen = Math.max(...lengths);
  if (minLen !== maxLen) {
    throw new Error(
      `series length mismatch: min=${minLen} max=${maxLen} — caller must align`,
    );
  }

  // Zero-variance 사전 스캔
  const zeroVarSet = new Set<string>();
  const warnings: CorrelationResult["warnings"] = [];
  for (const t of tickers) {
    if (sampleStdev(input.series[t]) === 0) {
      zeroVarSet.add(t);
      warnings.push({ ticker: t, reason: "zero_variance" });
    }
  }

  const n = tickers.length;
  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(NaN));

  for (let i = 0; i < n; i++) {
    if (zeroVarSet.has(tickers[i])) {
      // 행/열 전체 NaN — 사전 채움으로 끝
      continue;
    }
    // 대각선: pearson 직접 계산 + V5 assert (hardcode 금지)
    const diag = pearson(input.series[tickers[i]], input.series[tickers[i]]);
    if (!Number.isFinite(diag) || Math.abs(diag - 1) > V5_TOL) {
      throw new Error(
        `V5 violation: matrix[${i}][${i}] = ${diag} (expected 1.0 ± ${V5_TOL})`,
      );
    }
    matrix[i][i] = 1.0; // 정밀도 정규화 (assert 통과 후)
    for (let j = i + 1; j < n; j++) {
      if (zeroVarSet.has(tickers[j])) continue; // 행/열 NaN 유지
      const r = pearson(input.series[tickers[i]], input.series[tickers[j]]);
      matrix[i][j] = r;
      matrix[j][i] = r;
    }
  }

  return {
    period: input.period,
    tickers,
    matrix,
    method: "pearson",
    warnings,
  };
}
