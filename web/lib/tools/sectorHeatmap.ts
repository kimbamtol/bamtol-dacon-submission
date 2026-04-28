/**
 * getSectorHeatmap — ANALYSIS.md §8.2 (시각화 전용)
 *
 * 섹터 히트맵 렌더 입력 — W2·A4 그리드용.
 * 입력: 종목별 period 수익률 (이미 계산됨).
 * 출력: 섹터 그룹화 + 섹터 평균 수익률 + 컴포넌트 종목 목록.
 *
 * 반환 정렬: 섹터 평균 수익률 내림차순 (UI 노출 순서).
 */

export type SectorHeatmapInput = {
  period: string;
  data: ReadonlyArray<{
    ticker: string;
    name: string;
    sector_id: string;
    sector_name: string;
    return_pct: number;
  }>;
};

export type SectorHeatmapEntry = {
  sector_id: string;
  sector_name: string;
  return_pct: number;
  ticker_count: number;
  components: Array<{ ticker: string; name: string; return_pct: number }>;
};

export type SectorHeatmapResult = {
  period: string;
  sectors: SectorHeatmapEntry[];
};

export function getSectorHeatmap(
  input: SectorHeatmapInput,
): SectorHeatmapResult {
  const bySector = new Map<
    string,
    {
      name: string;
      components: Array<{ ticker: string; name: string; return_pct: number }>;
    }
  >();
  for (const row of input.data) {
    if (!bySector.has(row.sector_id)) {
      bySector.set(row.sector_id, { name: row.sector_name, components: [] });
    }
    bySector.get(row.sector_id)!.components.push({
      ticker: row.ticker,
      name: row.name,
      return_pct: row.return_pct,
    });
  }

  const sectors: SectorHeatmapEntry[] = [];
  for (const [sectorId, { name, components }] of bySector) {
    if (components.length === 0) continue;
    let sum = 0;
    for (const c of components) sum += c.return_pct;
    // 컴포넌트도 수익률 내림차순 정렬 (UI 친화)
    components.sort((a, b) => b.return_pct - a.return_pct);
    sectors.push({
      sector_id: sectorId,
      sector_name: name,
      return_pct: sum / components.length,
      ticker_count: components.length,
      components,
    });
  }

  // 섹터도 평균 수익률 내림차순
  sectors.sort((a, b) => b.return_pct - a.return_pct);

  return {
    period: input.period,
    sectors,
  };
}
