/**
 * 미국 주식 어댑터 — 정적 CSV (web/data/samples/us/{TICKER}.csv).
 *
 * 5종목(AAPL/MSFT/GOOGL/AMZN/META) + S&P 500 (SPX) 1Y 일봉, yfinance 1.3.0 스냅샷.
 * 외부 API 의존성 X — 데모 안정성 ↑.
 *
 * 수수료 / 세금: 미국 retail (e.g. SEC fee 미세, FINRA TAF, 자본이득세 별도).
 * 시연용 단순화: commission 0% (수수료 무료 broker), tax 0.00229% (SEC §31 fee 매도만).
 * Codex Round 1 권고 currency layer — USD로 일관.
 */

import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { DataAdapter, DailyBar, StockMeta } from "./types";

const DATA_DIR = path.join(process.cwd(), "data", "samples", "us");

const UNIVERSE: StockMeta[] = [
  { code: "AAPL", name: "Apple Inc.", sector: "Tech / Hardware", market: "NASDAQ", aliases: ["애플", "apple"] },
  { code: "MSFT", name: "Microsoft Corp.", sector: "Tech / Software", market: "NASDAQ", aliases: ["마이크로소프트", "microsoft"] },
  { code: "GOOGL", name: "Alphabet Inc. (Class A)", sector: "Tech / Internet", market: "NASDAQ", aliases: ["구글", "alphabet", "google"] },
  { code: "AMZN", name: "Amazon.com Inc.", sector: "Tech / E-commerce", market: "NASDAQ", aliases: ["아마존", "amazon"] },
  { code: "META", name: "Meta Platforms Inc.", sector: "Tech / Social", market: "NASDAQ", aliases: ["메타", "meta", "facebook"] },
];

// 모듈 캐시 (파일 IO 최소화).
const cache = new Map<string, DailyBar[]>();

async function readCsv(symbol: string): Promise<DailyBar[]> {
  const hit = cache.get(symbol);
  if (hit) return hit;
  const file = path.join(DATA_DIR, `${symbol}.csv`);
  const text = await fs.readFile(file, "utf8");
  const lines = text.trim().split(/\r?\n/);
  const out: DailyBar[] = [];
  // header skip.
  for (let i = 1; i < lines.length; i++) {
    const [date, open, high, low, close, volume] = lines[i].split(",");
    if (!date) continue;
    out.push({
      date,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    });
  }
  cache.set(symbol, out);
  return out;
}

export const US_EQUITY: DataAdapter = {
  id: "us-equity",
  displayName: "미국 주식 (NASDAQ 5종목 PoC)",
  currency: "USD",
  currencySymbol: "$",
  timezone: "America/New_York",
  tradingCalendar: "XNYS",
  priceAdjustment: "adjusted",
  defaultBenchmark: { id: "SPX", displayName: "S&P 500 지수" },
  feeProfile: {
    commissionRate: 0, // 미국 retail 무료 brokerage (Robinhood, IBKR Lite 등) 가정
    taxRate: 0.0000229, // SEC §31 fee (매도 0.00229%)
    slippageTicks: 0,
    label: "미국 retail 가정: 수수료 무료 · SEC fee 0.00229% (매도)",
  },
  disclaimer:
    "Yahoo Finance (yfinance 1.3.0) 1Y 스냅샷, 가격 split/dividend adjusted. 시연용 정적 CSV 5종목 + S&P 500. 라이센스: Yahoo Finance ToS. 실시간/풀 universe 아님.",

  async listUniverse(): Promise<StockMeta[]> {
    return UNIVERSE;
  },

  async getAvailableRange(): Promise<{ from: string | null; to: string | null }> {
    // CSV 파일 1개 (AAPL) 기준 — 모두 같은 yfinance 다운로드 윈도우.
    try {
      const all = await readCsv("AAPL");
      if (all.length === 0) return { from: null, to: null };
      return { from: all[0].date, to: all[all.length - 1].date };
    } catch {
      return { from: null, to: null };
    }
  },

  async getDailyOhlcv(code, fromDate, toDate): Promise<DailyBar[]> {
    const sym = code.toUpperCase();
    if (!UNIVERSE.some((u) => u.code === sym)) return [];
    const all = await readCsv(sym);
    return all.filter((b) => b.date >= fromDate && b.date <= toDate);
  },

  async getBenchmarkBars(benchmarkId): Promise<{ date: string; close: number }[]> {
    const bench = (benchmarkId ?? "SPX").toUpperCase();
    const all = await readCsv(bench);
    return all.map((b) => ({ date: b.date, close: b.close }));
  },
};
