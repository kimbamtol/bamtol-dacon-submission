import { describe, expect, it } from "vitest";
import {
  buildBusinessDays,
  generateMarketIndex,
  generateUniverseOhlcv,
} from "./synthetic";
import { UNIVERSE } from "../routing/universe";

describe("buildBusinessDays", () => {
  it("returns N business days ending at snapshot or earlier (no weekends)", () => {
    const days = buildBusinessDays(10);
    expect(days.length).toBe(10);
    for (const d of days) {
      const dt = new Date(`${d}T00:00:00Z`);
      const wk = dt.getUTCDay();
      expect(wk).not.toBe(0);
      expect(wk).not.toBe(6);
    }
  });

  it("days are monotonically increasing", () => {
    const days = buildBusinessDays(20);
    for (let i = 1; i < days.length; i++) {
      expect(days[i] > days[i - 1]).toBe(true);
    }
  });
});

describe("generateUniverseOhlcv", () => {
  it("covers all 50 tickers", () => {
    const map = generateUniverseOhlcv(60);
    expect(map.size).toBe(50);
    for (const e of UNIVERSE) {
      expect(map.has(e.code)).toBe(true);
    }
  });

  it("each ticker has the requested number of bars", () => {
    const map = generateUniverseOhlcv(60);
    for (const bars of map.values()) {
      expect(bars.length).toBe(60);
    }
  });

  it("is deterministic — same call returns identical close prices", () => {
    const a = generateUniverseOhlcv(30).get("005930")!;
    const b = generateUniverseOhlcv(30).get("005930")!;
    expect(a.map((x) => x.close)).toEqual(b.map((x) => x.close));
  });

  it("OHLC invariants: high >= max(open, close) and low <= min(open, close)", () => {
    const map = generateUniverseOhlcv(40);
    for (const [, bars] of map) {
      for (const b of bars) {
        expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close));
        expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close));
        expect(b.volume).toBeGreaterThan(0);
      }
    }
  });

  it("different tickers diverge (not identical paths)", () => {
    const map = generateUniverseOhlcv(60);
    const a = map.get("005930")!.map((x) => x.close);
    const b = map.get("000660")!.map((x) => x.close);
    expect(a).not.toEqual(b);
  });
});

describe("generateMarketIndex", () => {
  it("kospi/kosdaq series have same length as input bars", () => {
    const prices = generateUniverseOhlcv(40);
    const { kospi, kosdaq } = generateMarketIndex(prices);
    expect(kospi.length).toBe(40);
    expect(kosdaq.length).toBe(40);
  });
});
