import { describe, expect, it } from "vitest";
import {
  closesOf,
  getMarketIndexSlice,
  getOhlcvAll,
  getOhlcvSlice,
  getOhlcvSliceMany,
  periodDays,
} from "./snapshot";

describe("periodDays", () => {
  it("ALL → 252", () => {
    expect(periodDays("ALL")).toBe(252);
    expect(periodDays(null)).toBe(252);
  });
  it("named periods", () => {
    expect(periodDays("1W")).toBe(5);
    expect(periodDays("1M")).toBe(22);
    expect(periodDays("30D")).toBe(30);
    expect(periodDays("3M")).toBe(66);
    expect(periodDays("1Y")).toBe(252);
  });
});

describe("getOhlcvSlice", () => {
  it("returns null for unknown ticker", () => {
    expect(getOhlcvSlice("999999", "3M")).toBeNull();
  });
  it("samsung 3M slice has 66 bars", () => {
    const bars = getOhlcvSlice("005930", "3M");
    expect(bars?.length).toBe(66);
  });
  it("ALL → 252 bars", () => {
    expect(getOhlcvSlice("005930", "ALL")?.length).toBe(252);
  });
});

describe("getOhlcvSliceMany", () => {
  it("filters out unknown tickers", () => {
    const map = getOhlcvSliceMany(["005930", "999999", "000660"], "1M");
    expect(map.size).toBe(2);
    expect(map.has("005930")).toBe(true);
    expect(map.has("999999")).toBe(false);
  });
});

describe("getOhlcvAll", () => {
  it("returns all 50 tickers", () => {
    const map = getOhlcvAll("1W");
    expect(map.size).toBe(50);
    for (const bars of map.values()) {
      expect(bars.length).toBe(5);
    }
  });
});

describe("getMarketIndexSlice", () => {
  it("kospi/kosdaq each have requested length", () => {
    const { kospi, kosdaq } = getMarketIndexSlice("3M");
    expect(kospi.length).toBe(66);
    expect(kosdaq.length).toBe(66);
  });
});

describe("closesOf", () => {
  it("extracts close price array", () => {
    const bars = getOhlcvSlice("005930", "1W")!;
    const closes = closesOf(bars);
    expect(closes.length).toBe(5);
    expect(closes[0]).toBe(bars[0].close);
  });
});
