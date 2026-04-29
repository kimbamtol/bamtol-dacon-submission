/**
 * 한국 주식 어댑터 — 기존 인프라 wrapping (KIS API → TimescaleDB → snapshot 폴백).
 *
 * universe 50종목, 수수료 0.015% / 매도세 0.18% (KIS 기준), 벤치마크 KOSPI.
 */

import "server-only";
import { fetchOhlcvByCode } from "@/lib/data/db";
import { getMarketIndexSlice, getOhlcvSlice } from "@/lib/data/snapshot";
import { UNIVERSE } from "@/lib/routing/universe";
import type { DataAdapter, DailyBar, StockMeta } from "./types";

export const KOREA_EQUITY: DataAdapter = {
  id: "korea-equity",
  displayName: "한국 주식 (KOSPI/KOSDAQ)",
  currency: "KRW",
  currencySymbol: "₩",
  timezone: "Asia/Seoul",
  tradingCalendar: "XKRX",
  priceAdjustment: "raw",
  defaultBenchmark: { id: "KOSPI", displayName: "KOSPI 종합지수" },
  feeProfile: {
    commissionRate: 0.00015,
    taxRate: 0.0018,
    slippageTicks: 1,
    label: "KIS 기준 수수료 0.015% · 매도세 0.18% · 슬리피지 1틱",
  },
  disclaimer:
    "한국거래소(KRX) 일봉. KIS API ETL → TimescaleDB. ADR-003에 따라 시연 universe 50종목으로 제한. 가격 raw (배당/분할 미조정).",

  async listUniverse(): Promise<StockMeta[]> {
    return UNIVERSE.map((u) => ({
      code: u.code,
      name: u.name,
      sector: u.sector,
      market: u.market,
      aliases: u.aliases,
    }));
  },

  async getAvailableRange(): Promise<{ from: string | null; to: string | null }> {
    // 대표 종목 1건의 가장 넓은 1D 윈도우. KIS ETL 정책상 universe 전체가 대체로 같은 범위.
    try {
      const rows = await fetchOhlcvByCode("005930", "1D", { limit: 5000 });
      if (rows.length === 0) return { from: null, to: null };
      return {
        from: rows[0].timestamp.toISOString().slice(0, 10),
        to: rows[rows.length - 1].timestamp.toISOString().slice(0, 10),
      };
    } catch {
      return { from: null, to: null };
    }
  },

  async getDailyOhlcv(code, fromDate, toDate): Promise<DailyBar[]> {
    const from = new Date(`${fromDate}T00:00:00Z`);
    const to = new Date(`${toDate}T23:59:59Z`);
    try {
      const rows = await fetchOhlcvByCode(code, "1D", { from, to, limit: 5000 });
      if (rows.length > 0) {
        return rows.map((r) => ({
          date: r.timestamp.toISOString().slice(0, 10),
          open: r.open,
          high: r.high,
          low: r.low,
          close: r.close,
          volume: r.volume,
        }));
      }
    } catch {
      // 폴백 진입.
    }
    // snapshot 합성 폴백.
    const syn = getOhlcvSlice(code, "1Y") ?? [];
    return syn
      .filter((b) => b.date >= fromDate && b.date <= toDate)
      .map((b) => ({
        date: b.date,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      }));
  },

  async getBenchmarkBars(benchmarkId): Promise<{ date: string; close: number }[]> {
    const bench = (benchmarkId ?? "KOSPI").toUpperCase();
    const indices = getMarketIndexSlice("ALL");
    const bars = bench === "KOSDAQ" ? indices.kosdaq : indices.kospi;
    return bars.map((b) => ({ date: b.date, close: b.close }));
  },
};
