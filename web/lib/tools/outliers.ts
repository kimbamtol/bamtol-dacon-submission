/**
 * findOutliers — ANALYSIS.md §8.4
 *
 * 이상치 탐지 (zscore / mad / iqr).
 *
 * scope:
 *   - "universe": 전체 50종목 분포
 *   - "portfolio": 입력 tickers 부분집합 분포
 *   - "sector": 섹터 내 분포 (sector_id 지정 시 단일, null이면 전 섹터 반복)
 *
 * 안전값:
 *   - n_scope < 5 → outliers=[] + warning="insufficient_sample"
 *   - stdev/MAD/IQR == 0 → outliers=[] + warning="zero_dispersion"
 */

import { mean, sampleStdev, median, mad, quartiles } from "../metrics/_math";

export type OutlierMethod = "zscore" | "mad" | "iqr";
export type OutlierScope = "universe" | "portfolio" | "sector";

export type DataPoint = {
  ticker: string;
  sector_id: string;
  sector_name: string;
  value: number;
};

export type Outlier = {
  ticker: string;
  value: number;
  score: number; // method별 의미 (z·m·기준선 거리 normalize)
  sector_id: string;
  sector_name: string;
};

export type OutlierGroup = {
  sector_id: string | null;
  sector_name: string | null;
  n_scope: number;
  method: OutlierMethod;
  threshold: number;
  center: number; // mean (zscore) | median (mad/iqr)
  dispersion: number; // stdev (zscore) | MAD (mad) | IQR (iqr)
  outliers: Outlier[];
  warning?: "insufficient_sample" | "zero_dispersion";
};

export type FindOutliersResult = {
  scope: OutlierScope;
  metric?: string;
  period?: string;
  method: OutlierMethod;
  threshold: number;
  groups: OutlierGroup[];
};

const DEFAULT_THRESHOLD: Record<OutlierMethod, number> = {
  zscore: 2.0,
  mad: 2.5,
  iqr: 1.5,
};

const MIN_SAMPLE = 5;

function detectGroup(
  data: readonly DataPoint[],
  method: OutlierMethod,
  threshold: number,
  sectorId: string | null,
  sectorName: string | null,
): OutlierGroup {
  const n = data.length;
  if (n < MIN_SAMPLE) {
    return {
      sector_id: sectorId,
      sector_name: sectorName,
      n_scope: n,
      method,
      threshold,
      center: NaN,
      dispersion: NaN,
      outliers: [],
      warning: "insufficient_sample",
    };
  }

  const values = data.map((d) => d.value);

  if (method === "zscore") {
    const m = mean(values);
    const s = sampleStdev(values);
    if (s === 0) {
      return {
        sector_id: sectorId,
        sector_name: sectorName,
        n_scope: n,
        method,
        threshold,
        center: m,
        dispersion: 0,
        outliers: [],
        warning: "zero_dispersion",
      };
    }
    const outliers: Outlier[] = [];
    for (const d of data) {
      const z = (d.value - m) / s;
      if (Math.abs(z) >= threshold) {
        outliers.push({
          ticker: d.ticker,
          value: d.value,
          score: z,
          sector_id: d.sector_id,
          sector_name: d.sector_name,
        });
      }
    }
    return {
      sector_id: sectorId,
      sector_name: sectorName,
      n_scope: n,
      method,
      threshold,
      center: m,
      dispersion: s,
      outliers,
    };
  }

  if (method === "mad") {
    const med = median(values);
    const madVal = mad(values);
    if (madVal === 0) {
      return {
        sector_id: sectorId,
        sector_name: sectorName,
        n_scope: n,
        method,
        threshold,
        center: med,
        dispersion: 0,
        outliers: [],
        warning: "zero_dispersion",
      };
    }
    const SCALE = 1.4826; // MAD → stdev consistency factor
    const outliers: Outlier[] = [];
    for (const d of data) {
      const score = Math.abs(d.value - med) / (SCALE * madVal);
      if (score >= threshold) {
        outliers.push({
          ticker: d.ticker,
          value: d.value,
          score: ((d.value - med) / (SCALE * madVal)),
          sector_id: d.sector_id,
          sector_name: d.sector_name,
        });
      }
    }
    return {
      sector_id: sectorId,
      sector_name: sectorName,
      n_scope: n,
      method,
      threshold,
      center: med,
      dispersion: madVal,
      outliers,
    };
  }

  // iqr (Tukey)
  const { q1, q3, iqr } = quartiles(values);
  if (iqr === 0) {
    return {
      sector_id: sectorId,
      sector_name: sectorName,
      n_scope: n,
      method,
      threshold,
      center: median(values),
      dispersion: 0,
      outliers: [],
      warning: "zero_dispersion",
    };
  }
  const k = threshold;
  const loBound = q1 - k * iqr;
  const hiBound = q3 + k * iqr;
  const outliers: Outlier[] = [];
  for (const d of data) {
    if (d.value < loBound || d.value > hiBound) {
      const score =
        d.value < loBound
          ? (d.value - loBound) / iqr
          : (d.value - hiBound) / iqr;
      outliers.push({
        ticker: d.ticker,
        value: d.value,
        score,
        sector_id: d.sector_id,
        sector_name: d.sector_name,
      });
    }
  }
  return {
    sector_id: sectorId,
    sector_name: sectorName,
    n_scope: n,
    method,
    threshold,
    center: median(values),
    dispersion: iqr,
    outliers,
  };
}

export function findOutliers(input: {
  data: readonly DataPoint[];
  scope: OutlierScope;
  method?: OutlierMethod;
  threshold?: number;
  sector_id?: string;
  metric?: string;
  period?: string;
}): FindOutliersResult {
  const method = input.method ?? "zscore";
  const threshold = input.threshold ?? DEFAULT_THRESHOLD[method];

  if (input.scope === "sector") {
    const groups: OutlierGroup[] = [];
    if (input.sector_id) {
      const filtered = input.data.filter((d) => d.sector_id === input.sector_id);
      const name = filtered[0]?.sector_name ?? input.sector_id;
      groups.push(detectGroup(filtered, method, threshold, input.sector_id, name));
    } else {
      const bySector = new Map<string, DataPoint[]>();
      for (const d of input.data) {
        if (!bySector.has(d.sector_id)) bySector.set(d.sector_id, []);
        bySector.get(d.sector_id)!.push(d);
      }
      for (const [sectorId, points] of bySector) {
        const name = points[0]?.sector_name ?? sectorId;
        groups.push(detectGroup(points, method, threshold, sectorId, name));
      }
    }
    return {
      scope: input.scope,
      metric: input.metric,
      period: input.period,
      method,
      threshold,
      groups,
    };
  }

  // universe / portfolio: 단일 그룹
  return {
    scope: input.scope,
    metric: input.metric,
    period: input.period,
    method,
    threshold,
    groups: [detectGroup(input.data, method, threshold, null, null)],
  };
}
