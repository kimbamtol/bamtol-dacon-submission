/**
 * getSectorAggregate — ANALYSIS.md §7
 *
 * 섹터별 metric 평균 (동일 가중).
 *
 * 결측 처리 (Codex 검토 2026-04-27 반영):
 *   - 일부 종목 결측 → 결측 제외 후 평균
 *   - 50% 이상 결측 → **sectors 배열에서 제외** + 상위 `warnings` 필드에 명시
 *     (V6 "n_members > 0" 보장: sectors 안의 모든 행은 유효한 평균 보유)
 *
 * value=null 또는 NaN을 결측으로 간주.
 */

const MISSING_THRESHOLD = 0.5;

export type SectorAggregateInput = {
  metric: string;
  period?: string;
  data: ReadonlyArray<{
    ticker: string;
    sector_id: string;
    sector_name: string;
    value: number | null;
  }>;
};

export type SectorAggregateRow = {
  sector_id: string;
  sector_name: string;
  value: number; // V6: 항상 유효 (n_members > 0)
  n_members: number;
  n_total: number;
};

export type SectorAggregateWarning = {
  sector_id: string;
  sector_name: string;
  reason: "majority_missing";
  n_members: number;
  n_total: number;
};

export type SectorAggregateResult = {
  metric: string;
  period?: string;
  sectors: SectorAggregateRow[];
  warnings: SectorAggregateWarning[];
};

function isMissing(v: number | null): boolean {
  return v === null || !Number.isFinite(v);
}

export function getSectorAggregate(
  input: SectorAggregateInput,
): SectorAggregateResult {
  const bySector = new Map<
    string,
    { name: string; values: (number | null)[] }
  >();
  for (const row of input.data) {
    if (!bySector.has(row.sector_id)) {
      bySector.set(row.sector_id, { name: row.sector_name, values: [] });
    }
    bySector.get(row.sector_id)!.values.push(row.value);
  }

  const sectors: SectorAggregateRow[] = [];
  const warnings: SectorAggregateWarning[] = [];

  for (const [sectorId, { name, values }] of bySector) {
    const total = values.length;
    const valid = values.filter((v): v is number => !isMissing(v));
    const missing = total - valid.length;
    const missingRatio = total === 0 ? 0 : missing / total;

    if (missingRatio >= MISSING_THRESHOLD || valid.length === 0) {
      warnings.push({
        sector_id: sectorId,
        sector_name: name,
        reason: "majority_missing",
        n_members: valid.length,
        n_total: total,
      });
      continue;
    }

    let sum = 0;
    for (const v of valid) sum += v;
    sectors.push({
      sector_id: sectorId,
      sector_name: name,
      value: sum / valid.length,
      n_members: valid.length,
      n_total: total,
    });
  }

  return {
    metric: input.metric,
    period: input.period,
    sectors,
    warnings,
  };
}
