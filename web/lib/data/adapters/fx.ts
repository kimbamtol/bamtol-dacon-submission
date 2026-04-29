/**
 * 환율 어댑터 (PoC stub) — 인터페이스 시연용. 실제 데이터 미구현.
 *
 * Skills.md가 자산군 무관하게 적용 가능함을 보여주는 placeholder.
 */

import "server-only";
import type { DataAdapter, DailyBar, StockMeta } from "./types";

export const FX: DataAdapter = {
  id: "fx",
  displayName: "환율 (준비 중)",
  currency: "USD",
  currencySymbol: "$",
  timezone: "UTC",
  tradingCalendar: "FX24",
  priceAdjustment: "raw",
  defaultBenchmark: { id: "DXY", displayName: "달러 인덱스 (DXY)" },
  feeProfile: {
    commissionRate: 0,
    taxRate: 0,
    slippageTicks: 0,
    label: "FX OTC — 스프레드만 적용 (시연 미구현)",
  },
  disclaimer: "환율 어댑터는 인터페이스 PoC. 실제 데이터 / 백테스트 미구현.",

  async listUniverse(): Promise<StockMeta[]> {
    return [];
  },
  async getAvailableRange(): Promise<{ from: string | null; to: string | null }> {
    return { from: null, to: null };
  },
  async getDailyOhlcv(): Promise<DailyBar[]> {
    return [];
  },
  async getBenchmarkBars(): Promise<{ date: string; close: number }[]> {
    return [];
  },
};
