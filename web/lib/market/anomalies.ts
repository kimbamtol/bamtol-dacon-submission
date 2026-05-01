/**
 * "오늘의 시장 이상징후" 4 룰 탐지 (server-only).
 *
 * 룰 (Codex Round 1 권고 임계값):
 *   1. RSI(14) < 30                    — 과매도
 *   2. 거래량 ≥ 20일 평균 ×2           — 거래량 폭증 (저거래량 방어: 20일 평균 ≥ 10000주)
 *   3. 30일 신저점 + 당일 음수 변동    — MDD 신저점 (품질 보강)
 *   4. |Jensen α (vs 자기 시장)| ≥ 5%p — 시장 괴리
 *
 * 룰별 정렬: 강도 내림차순 (RSI 낮을수록, 거래량 비율 클수록, 낙폭 클수록, |α| 클수록).
 * 한 종목이 여러 룰에 걸리면 각 룰 그룹에 모두 등장. 헤더에 중복 제거 종목 수 표기.
 */

import "server-only";
import { UNIVERSE, findByCode } from "@/lib/routing/universe";
import { getMarketIndexSlice } from "@/lib/data/snapshot";
import { computeRiskMetrics } from "@/lib/backtest/risk-metrics";
import { rsiSeries } from "@/lib/indicators/series";
import { getUniverseDailyOhlcv, type DailyBar } from "./universe-ohlcv";
import type { AnomaliesResult, AnomalyHit, AnomalyType } from "./anomalies-types";

const TTL_MS = 60 * 60 * 1000; // 1시간 (시장 데이터 변동 ↑)

const RSI_OVERSOLD = 30;
const VOLUME_MULT = 2;
const VOLUME_AVG_MIN = 10000; // 저거래량 종목 false positive 방어
const VOLUME_AVG_WINDOW = 20;
const DRAWDOWN_WINDOW = 30;
const ALPHA_THRESHOLD = 0.30; // 30%p (MAX_PER_GROUP=10이 상위만 잘라줌 — Codex Round 1)
const MAX_PER_GROUP = 10;

let cached: { value: AnomaliesResult; at: number } | null = null;
let pending: Promise<AnomaliesResult> | null = null;

export async function getAnomalies(force = false): Promise<AnomaliesResult> {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (pending) return pending;
  pending = compute();
  try {
    const v = await pending;
    cached = { value: v, at: Date.now() };
    return v;
  } finally {
    pending = null;
  }
}

/** 캐시 무효화 — ingest timer ExecStartPost가 호출. pending도 함께 클리어해 stale write 회피. */
export function invalidateAnomaliesCache(): void {
  cached = null;
  pending = null;
}

async function compute(): Promise<AnomaliesResult> {
  const ohlcv = await getUniverseDailyOhlcv();
  const indices = getMarketIndexSlice("ALL");

  const groups: Record<AnomalyType, AnomalyHit[]> = {
    rsi_oversold: [],
    volume_spike: [],
    drawdown_low: [],
    market_alpha: [],
  };
  const uniqueCodes = new Set<string>();
  let asOf: string | null = null;

  for (const u of UNIVERSE) {
    const bars = ohlcv.byCode.get(u.code);
    if (!bars || bars.length < 60) continue;
    const last = bars[bars.length - 1];
    if (asOf == null || last.date > asOf) asOf = last.date;

    // 1. RSI(14)
    const closes = bars.map((b) => b.close);
    const rs = rsiSeries(closes, 14);
    const lastRsi = rs[rs.length - 1];
    if (lastRsi != null && Number.isFinite(lastRsi) && lastRsi < RSI_OVERSOLD) {
      groups.rsi_oversold.push({
        code: u.code,
        name: u.name,
        sector: u.sector,
        market: u.market,
        type: "rsi_oversold",
        value: lastRsi,
        detail: `RSI(14) ${lastRsi.toFixed(1)} (< ${RSI_OVERSOLD})`,
        strength: RSI_OVERSOLD - lastRsi, // 낮을수록 강함
      });
      uniqueCodes.add(u.code);
    }

    // 2. 거래량 spike
    if (bars.length >= VOLUME_AVG_WINDOW + 1) {
      const recentN = bars.slice(-VOLUME_AVG_WINDOW - 1, -1); // 직전 N봉
      const avgVol =
        recentN.reduce((a, b) => a + b.volume, 0) / recentN.length;
      if (
        avgVol >= VOLUME_AVG_MIN &&
        last.volume >= avgVol * VOLUME_MULT
      ) {
        const ratio = last.volume / avgVol;
        groups.volume_spike.push({
          code: u.code,
          name: u.name,
          sector: u.sector,
          market: u.market,
          type: "volume_spike",
          value: ratio,
          detail: `거래량 ${formatVolume(last.volume)} (20일 평균 ${formatVolume(avgVol)}의 ${ratio.toFixed(1)}배)`,
          strength: ratio,
        });
        uniqueCodes.add(u.code);
      }
    }

    // 3. 30일 신저점 + 당일 음수
    if (bars.length >= DRAWDOWN_WINDOW + 1) {
      const window = bars.slice(-DRAWDOWN_WINDOW);
      const minClose = Math.min(...window.map((b) => b.close));
      const prevClose = bars[bars.length - 2].close;
      const dailyChg = (last.close - prevClose) / prevClose;
      if (last.close === minClose && dailyChg < 0) {
        groups.drawdown_low.push({
          code: u.code,
          name: u.name,
          sector: u.sector,
          market: u.market,
          type: "drawdown_low",
          value: dailyChg,
          detail: `30일 신저점 ${last.close.toLocaleString("ko-KR")} (당일 ${(dailyChg * 100).toFixed(2)}%)`,
          strength: -dailyChg, // 낙폭 클수록 강함
        });
        uniqueCodes.add(u.code);
      }
    }

    // 4. 시장 대비 괴리 (Jensen α — 자기 시장 벤치마크)
    const benchBars = u.market === "KOSDAQ" ? indices.kosdaq : indices.kospi;
    const stratCurve: [string, number][] = bars.map((b) => [b.date, b.close]);
    const risk = computeRiskMetrics(stratCurve, benchBars, u.market);
    if (
      risk.alphaJensen != null &&
      Math.abs(risk.alphaJensen) >= ALPHA_THRESHOLD
    ) {
      groups.market_alpha.push({
        code: u.code,
        name: u.name,
        sector: u.sector,
        market: u.market,
        type: "market_alpha",
        value: risk.alphaJensen,
        detail: `vs ${u.market} α ${risk.alphaJensen >= 0 ? "+" : "−"}${(Math.abs(risk.alphaJensen) * 100).toFixed(1)}%p`,
        strength: Math.abs(risk.alphaJensen),
      });
      uniqueCodes.add(u.code);
    }
  }

  // 룰별 정렬 (강도 내림차순) + 상위 MAX_PER_GROUP개로 제한
  for (const k of Object.keys(groups) as AnomalyType[]) {
    groups[k].sort((a, b) => b.strength - a.strength);
    if (groups[k].length > MAX_PER_GROUP) {
      groups[k] = groups[k].slice(0, MAX_PER_GROUP);
    }
  }
  // uniqueCodes 재계산 (slice 후).
  uniqueCodes.clear();
  for (const arr of Object.values(groups)) for (const h of arr) uniqueCodes.add(h.code);

  let totalHits = 0;
  for (const k of Object.keys(groups) as AnomalyType[]) totalHits += groups[k].length;

  return {
    groups,
    uniqueCodeCount: uniqueCodes.size,
    totalHits,
    asOf,
    generatedAt: new Date().toISOString(),
  };
}

function formatVolume(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return String(Math.round(v));
}

export function findStockMeta(code: string) {
  return findByCode(code);
}

// dummy import to ensure DailyBar type linked (tree shake safety).
export type _DailyBar = DailyBar;
