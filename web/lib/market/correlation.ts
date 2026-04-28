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
import { fetchOhlcvByCode, type OhlcvRow } from "@/lib/data/db";
import { getOhlcvAll } from "@/lib/data/snapshot";
import { UNIVERSE } from "@/lib/routing/universe";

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

/** DB에서 50종목 1Y 일봉 병렬 fetch. 실패 종목은 빈 배열. */
async function fetchAllUniverse1YBars(): Promise<Map<string, { date: string; close: number }[]>> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 380); // 1Y + α (휴장일 여유)
  const out = new Map<string, { date: string; close: number }[]>();
  const codes = UNIVERSE.map((u) => u.code);
  const results = await Promise.all(
    codes.map(async (c) => {
      try {
        const rows = await fetchOhlcvByCode(c, "1D", { from: since, limit: 400 });
        return { code: c, rows };
      } catch {
        return { code: c, rows: [] as OhlcvRow[] };
      }
    }),
  );
  for (const { code, rows } of results) {
    out.set(
      code,
      rows.map((r) => ({
        date: r.timestamp.toISOString().slice(0, 10),
        close: r.close,
      })),
    );
  }
  return out;
}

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

  // 1Y 일봉 fetch — DB 우선, 실패/누락 시 snapshot 합성으로 폴백 (개별 종목 단위).
  let bars: Map<string, { date: string; close: number }[]>;
  try {
    bars = await fetchAllUniverse1YBars();
  } catch {
    bars = new Map();
  }
  const synthetic = getOhlcvAll("1Y");

  // 종목별 returns + date 시리즈.
  const series = codes.map((c) => {
    let b = bars.get(c.code);
    if (!b || b.length < 60) {
      const syn = synthetic.get(c.code);
      if (syn && syn.length >= 60) {
        b = syn.map((x) => ({ date: x.date, close: x.close }));
      }
    }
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
