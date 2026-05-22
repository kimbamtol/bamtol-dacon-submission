/**
 * 50종목 1Y 종가 상관관계 매트릭스 (server-only).
 *
 * 정책 (Codex Round 1):
 *  - simple daily returns
 *  - pair intersection 기준 ≥ MIN_PAIR_BARS(120 거래일) 미만이면 null (신주/거래정지 방어)
 *  - NaN/Infinity는 응답 전 null로 변환
 *  - 모듈 캐시 + TTL 1일 (단일 systemd 인스턴스 가정)
 */

import "server-only";
import { UNIVERSE } from "@/lib/routing/universe";
import { getUniverseDailyOhlcv } from "./universe-ohlcv";

const MIN_PAIR_BARS = 120;
const TTL_MS = 24 * 60 * 60 * 1000;

export type CorrelationCell = number | null;

export type CorrelationMatrix = {
  /** 행/열에 해당하는 종목 메타. 길이 N. */
  codes: { code: string; name: string; sector: string; market: string }[];
  /** N×N 매트릭스. matrix[i][j] = corr(codes[i], codes[j]). 자기 자신은 1, 부족한 pair는 null. */
  matrix: CorrelationCell[][];
  /** 정렬: "sector" (섹터→이름) 기본. */
  sortedBy: "sector" | "code";
  /** 사용된 1Y 윈도우 첫/마지막 거래일. */
  startDate: string | null;
  endDate: string | null;
  /** 계산 시각 (UTC ISO). */
  generatedAt: string;
  /** 분포 통계 (UI 색상 중심값 결정에 활용). */
  stats: {
    /** 자기 자신 / null 제외, 모든 pair corr의 중앙값. */
    median: number;
    /** min, max. */
    min: number;
    max: number;
    /** 유효 pair 수. */
    pairs: number;
  };
};

/** 단순 일수익률. price <= 0 보호. */
function simpleReturns(closes: number[], dates: string[]): {
  ret: number[];
  date: string[];
} {
  const r: number[] = [];
  const d: string[] = [];
  for (let i = 1; i < closes.length; i++) {
    const p = closes[i - 1];
    if (p <= 0 || !Number.isFinite(p) || !Number.isFinite(closes[i])) continue;
    r.push((closes[i] - p) / p);
    d.push(dates[i]);
  }
  return { ret: r, date: d };
}

/** Pearson corr. n-1 분모. 분산 0이면 null. */
function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx <= 0 || syy <= 0) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  if (!Number.isFinite(r)) return null;
  return Math.max(-1, Math.min(1, r));
}

let cached: { value: CorrelationMatrix; at: number } | null = null;
let pending: Promise<CorrelationMatrix> | null = null;

export async function getCorrelationMatrix(force = false): Promise<CorrelationMatrix> {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (pending) return pending;
  pending = computeCorrelationMatrix();
  try {
    const v = await pending;
    cached = { value: v, at: Date.now() };
    return v;
  } finally {
    pending = null;
  }
}

/** 캐시 무효화 — ingest timer ExecStartPost가 호출. pending도 함께 클리어해 stale write 회피. */
export function invalidateCorrelationCache(): void {
  cached = null;
  pending = null;
}

/**
 * 특정 섹터에 속한 종목들만의 상관 부분 매트릭스.
 * 전체 50x50 캐시를 재사용해 sub-slice. 2종 미만이면 null.
 */
export async function getSectorCorrelationMatrix(
  sector: string,
): Promise<CorrelationMatrix | null> {
  const full = await getCorrelationMatrix();
  const idx: number[] = [];
  full.codes.forEach((c, i) => {
    if (c.sector === sector) idx.push(i);
  });
  if (idx.length < 2) return null;
  return {
    codes: idx.map((i) => full.codes[i]),
    matrix: idx.map((i) => idx.map((j) => full.matrix[i][j])),
    sortedBy: full.sortedBy,
    startDate: full.startDate,
    endDate: full.endDate,
    generatedAt: full.generatedAt,
    stats: full.stats,
  };
}

async function computeCorrelationMatrix(): Promise<CorrelationMatrix> {

  // 정렬: 섹터 → 이름. 동일 섹터 내에서 알파벳/한글 자연순.
  const sorted = [...UNIVERSE].sort((a, b) => {
    if (a.sector !== b.sector) return a.sector.localeCompare(b.sector, "ko");
    return a.name.localeCompare(b.name, "ko");
  });
  const codes = sorted.map((u) => ({
    code: u.code,
    name: u.name,
    sector: u.sector,
    market: u.market,
  }));

  // 공통 데이터 레이어 — universe-ohlcv 모듈 캐시 사용.
  const ohlcv = await getUniverseDailyOhlcv();

  // 종목별 returns + date 시리즈.
  const series = codes.map((c) => {
    const b = ohlcv.byCode.get(c.code);
    if (!b || b.length < 2) return null;
    const closes = b.map((x) => x.close);
    const dates = b.map((x) => x.date);
    return simpleReturns(closes, dates);
  });

  // pair Pearson — date intersection.
  const N = codes.length;
  const matrix: CorrelationCell[][] = [];
  let pairs = 0;
  let sum = 0;
  let mn = 1;
  let mx = -1;
  const allCorrs: number[] = [];

  for (let i = 0; i < N; i++) {
    matrix.push(new Array(N).fill(null));
    matrix[i][i] = 1;
  }

  for (let i = 0; i < N; i++) {
    const si = series[i];
    if (!si) continue;
    const dateMap = new Map<string, number>();
    si.date.forEach((d, idx) => dateMap.set(d, idx));
    for (let j = i + 1; j < N; j++) {
      const sj = series[j];
      if (!sj) continue;
      // intersection — sj.date 기준 si index 찾기.
      const xs: number[] = [];
      const ys: number[] = [];
      for (let k = 0; k < sj.date.length; k++) {
        const idxI = dateMap.get(sj.date[k]);
        if (idxI == null) continue;
        xs.push(si.ret[idxI]);
        ys.push(sj.ret[k]);
      }
      if (xs.length < MIN_PAIR_BARS) continue;
      const r = pearson(xs, ys);
      if (r == null) continue;
      matrix[i][j] = r;
      matrix[j][i] = r;
      pairs++;
      sum += r;
      if (r < mn) mn = r;
      if (r > mx) mx = r;
      allCorrs.push(r);
    }
  }

  // median (정렬 기반).
  let median = 0;
  if (allCorrs.length > 0) {
    const sortedC = [...allCorrs].sort((a, b) => a - b);
    const m = Math.floor(sortedC.length / 2);
    median =
      sortedC.length % 2 === 1
        ? sortedC[m]
        : (sortedC[m - 1] + sortedC[m]) / 2;
  }

  // 윈도우 first/last date — 데이터가 있는 첫 종목 기준.
  const firstWithBars = series.find((s): s is { ret: number[]; date: string[] } => s != null);
  const startDate = firstWithBars?.date[0] ?? null;
  const endDate = firstWithBars?.date[firstWithBars.date.length - 1] ?? null;

  const value: CorrelationMatrix = {
    codes,
    matrix,
    sortedBy: "sector",
    startDate,
    endDate,
    generatedAt: new Date().toISOString(),
    stats: {
      median: pairs > 0 ? median : 0,
      min: pairs > 0 ? mn : 0,
      max: pairs > 0 ? mx : 0,
      pairs,
    },
  };
  cached = { value, at: Date.now() };
  return value;
}
