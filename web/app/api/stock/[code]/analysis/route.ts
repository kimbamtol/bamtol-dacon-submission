/**
 * GET /api/stock/[code]/analysis?type=<A4|A5|A6|A7|A8> — 종목 분석 카드 데이터.
 *
 * 통합 endpoint. 각 type별로 다른 페이로드 반환:
 *   - A4 섹터 비교: 같은 섹터 메트릭 평균 vs 현재 종목
 *   - A5 종목 순위: 현재 종목의 universe 내 순위 (return, vol, sharpe)
 *   - A6 상관관계: 같은 섹터 부분 상관 매트릭스 (correlation lib 재사용)
 *   - A7 변동성·모멘텀: 50종목 산포도 (vol vs 60D momentum)
 *   - A8 백테스트: 현재 종목 strategy preset별 결과 요약
 */

import { getSectorCorrelationMatrix } from "@/lib/market/correlation";
import { getStrategyDetail, getSummary } from "@/lib/backtest/results";
import { findByCode } from "@/lib/routing/universe";
import { lookupStockMeta } from "@/lib/data/stock-meta";
import { getBucketOhlcv, bucketOf, type BucketStockMeta } from "@/lib/market/bucket-ohlcv";
import type { DailyBar } from "@/lib/market/universe-ohlcv";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function dailyReturns(bars: DailyBar[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const p = bars[i - 1].close;
    if (p <= 0) continue;
    r.push((bars[i].close - p) / p);
  }
  return r;
}

function annualizedReturn(bars: DailyBar[]): number | null {
  if (bars.length < 2) return null;
  const first = bars[0].close;
  const last = bars[bars.length - 1].close;
  if (first <= 0) return null;
  const days = bars.length;
  return Math.pow(last / first, 252 / days) - 1;
}

function annualizedVol(rets: number[]): number | null {
  const n = rets.length;
  if (n < 2) return null;
  const mean = rets.reduce((s, x) => s + x, 0) / n;
  const variance = rets.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1);
  return Math.sqrt(variance * 252);
}

function maxDrawdown(bars: DailyBar[]): number | null {
  if (bars.length < 2) return null;
  let peak = bars[0].close;
  let mdd = 0;
  for (const b of bars) {
    if (b.close > peak) peak = b.close;
    const dd = (b.close - peak) / peak;
    if (dd < mdd) mdd = dd;
  }
  return mdd;
}

function momentum60D(bars: DailyBar[]): number | null {
  if (bars.length < 60) return null;
  const last = bars[bars.length - 1].close;
  const past = bars[bars.length - 60].close;
  if (past <= 0) return null;
  return last / past - 1;
}

type Metrics = {
  return1Y: number | null;
  vol: number | null;
  sharpe: number | null;
  mdd: number | null;
  mom60: number | null;
};

function computeMetrics(bars: DailyBar[]): Metrics {
  const ret = annualizedReturn(bars);
  const rets = dailyReturns(bars);
  const vol = annualizedVol(rets);
  const sharpe = ret != null && vol != null && vol > 0 ? ret / vol : null;
  return {
    return1Y: ret,
    vol,
    sharpe,
    mdd: maxDrawdown(bars),
    mom60: momentum60D(bars),
  };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "";

  // 1) KR universe in-memory lookup → fallback DB lookup (US/Crypto)
  let metaName = "";
  let metaSector = "";
  let metaMarket = "";
  const kr = findByCode(code);
  if (kr) {
    metaName = kr.name;
    metaSector = kr.sector;
    metaMarket = kr.market;
  } else {
    const m = await lookupStockMeta(code);
    if (!m) {
      return Response.json({ error: "unknown_code", code }, { status: 404 });
    }
    metaName = m.name;
    metaSector = m.sector;
    metaMarket = m.market;
  }
  const bucket = bucketOf(metaMarket);

  // A8 — 사전 백테스트 결과는 KR universe 50종 한정
  if (type === "A8") {
    if (bucket !== "KR") {
      return Response.json(
        {
          error: "kr_only",
          code,
          message: "사전 백테스트는 한국 50종에 대해서만 미리 계산되어 있습니다",
        },
        { status: 404 },
      );
    }
    const sum = getSummary();
    const rows = sum.presets
      .map((p) => {
        const detail = getStrategyDetail(p.key, code);
        if (!detail || "error" in detail) return null;
        return {
          preset: p.key,
          label: p.name,
          metrics: detail.metrics,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r != null);
    return Response.json({
      type: "A8",
      code,
      name: metaName,
      period: sum.period,
      rows,
    });
  }

  // A6 — 같은 섹터 상관. KR은 캐시된 50종 매트릭스 sub-slice, US/Crypto는 bucket-ohlcv에서 즉시 계산
  if (type === "A6") {
    if (bucket === "KR") {
      const sub = await getSectorCorrelationMatrix(metaSector);
      if (!sub) {
        return Response.json(
          { error: "sector_insufficient", sector: metaSector },
          { status: 404 },
        );
      }
      return Response.json({ type: "A6", sector: metaSector, matrix: sub });
    }
    // US/Crypto: bucket-ohlcv에서 같은 섹터 종목들 추출 → 일수익률 Pearson
    const data = await getBucketOhlcv(bucket);
    const peers = data.metas.filter((m) => m.sector === metaSector);
    if (peers.length < 2) {
      return Response.json(
        { error: "sector_insufficient", sector: metaSector, bucket },
        { status: 404 },
      );
    }
    const matrix = buildCorrMatrix(peers, data.byCode);
    return Response.json({ type: "A6", sector: metaSector, matrix });
  }

  // A4·A5·A7은 bucket-ohlcv 기반 메트릭 계산
  const bucketData = await getBucketOhlcv(bucket);
  const all = bucketData.metas.map((u) => {
    const bars = bucketData.byCode.get(u.code) ?? [];
    return { code: u.code, name: u.name, sector: u.sector, bars, metrics: computeMetrics(bars) };
  });

  const me = all.find((x) => x.code === code);
  if (!me) {
    return Response.json({ error: "no_ohlcv", code }, { status: 404 });
  }

  if (type === "A4") {
    const peers = all.filter((x) => x.sector === metaSector && x.code !== code);
    function avg(field: keyof Metrics): number | null {
      const vs = peers.map((p) => p.metrics[field]).filter((v): v is number => v != null);
      if (vs.length === 0) return null;
      return vs.reduce((s, x) => s + x, 0) / vs.length;
    }
    return Response.json({
      type: "A4",
      code,
      name: metaName,
      sector: metaSector,
      bucket,
      peerCount: peers.length,
      me: me.metrics,
      peerAvg: {
        return1Y: avg("return1Y"),
        vol: avg("vol"),
        sharpe: avg("sharpe"),
        mdd: avg("mdd"),
        mom60: avg("mom60"),
      },
    });
  }

  if (type === "A5") {
    const myMetrics = me.metrics;
    const rank = (field: keyof Metrics, direction: "desc" | "asc"): number | null => {
      const v = myMetrics[field];
      if (v == null) return null;
      const valid = all.map((x) => x.metrics[field]).filter((x): x is number => x != null);
      const sorted = valid.slice().sort((a, b) => (direction === "desc" ? b - a : a - b));
      const idx = sorted.indexOf(v);
      return idx >= 0 ? idx + 1 : null;
    };
    return Response.json({
      type: "A5",
      code,
      name: metaName,
      bucket,
      universeSize: all.length,
      me: myMetrics,
      rank: {
        return1Y: rank("return1Y", "desc"),
        vol: rank("vol", "asc"),
        sharpe: rank("sharpe", "desc"),
        mdd: rank("mdd", "desc"),
        mom60: rank("mom60", "desc"),
      },
    });
  }

  if (type === "A7") {
    const points = all
      .map((x) => ({
        code: x.code,
        name: x.name,
        sector: x.sector as string,
        vol: x.metrics.vol,
        mom60: x.metrics.mom60,
      }))
      .filter(
        (p): p is { code: string; name: string; sector: string; vol: number; mom60: number } =>
          p.vol != null && p.mom60 != null,
      );
    return Response.json({
      type: "A7",
      currentCode: code,
      bucket,
      points,
    });
  }

  return Response.json({ error: "unknown_type", type }, { status: 400 });
}

/** Pearson 상관 매트릭스 빌더 — US/Crypto A6용 (KR은 캐시된 50종 매트릭스 sub-slice). */
function buildCorrMatrix(
  peers: BucketStockMeta[],
  byCode: Map<string, DailyBar[]>,
) {
  // 종목별 일수익률 시리즈 + 날짜 정렬
  const series = peers.map((m) => {
    const bars = byCode.get(m.code) ?? [];
    const r: number[] = [];
    const d: string[] = [];
    for (let i = 1; i < bars.length; i++) {
      const p = bars[i - 1].close;
      if (p <= 0 || !Number.isFinite(p) || !Number.isFinite(bars[i].close)) continue;
      r.push((bars[i].close - p) / p);
      d.push(bars[i].date);
    }
    return { code: m.code, name: m.name, sector: m.sector, market: m.market, r, d };
  });

  const N = series.length;
  const matrix: (number | null)[][] = Array.from({ length: N }, () =>
    Array<number | null>(N).fill(null),
  );
  let minV = Infinity;
  let maxV = -Infinity;
  const allVals: number[] = [];
  for (let i = 0; i < N; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < N; j++) {
      const c = pearsonAligned(series[i], series[j]);
      matrix[i][j] = c;
      matrix[j][i] = c;
      if (c != null && Number.isFinite(c)) {
        allVals.push(c);
        if (c < minV) minV = c;
        if (c > maxV) maxV = c;
      }
    }
  }
  const sorted = allVals.slice().sort((a, b) => a - b);
  const median = sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];

  return {
    codes: peers.map((m) => ({
      code: m.code,
      name: m.name,
      sector: m.sector,
      market: m.market,
    })),
    matrix,
    sortedBy: "sector" as const,
    startDate: null,
    endDate: null,
    generatedAt: new Date().toISOString(),
    stats: {
      median,
      min: allVals.length === 0 ? 0 : minV,
      max: allVals.length === 0 ? 0 : maxV,
      pairs: allVals.length,
    },
  };
}

function pearsonAligned(
  a: { r: number[]; d: string[] },
  b: { r: number[]; d: string[] },
): number | null {
  // 날짜 교집합 추출
  const mb = new Map<string, number>();
  for (let i = 0; i < b.d.length; i++) mb.set(b.d[i], b.r[i]);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < a.d.length; i++) {
    const bi = mb.get(a.d[i]);
    if (bi == null) continue;
    xs.push(a.r[i]);
    ys.push(bi);
  }
  const n = xs.length;
  if (n < 60) return null;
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
  const v = sxy / Math.sqrt(sxx * syy);
  if (!Number.isFinite(v)) return null;
  return Math.max(-1, Math.min(1, v));
}
