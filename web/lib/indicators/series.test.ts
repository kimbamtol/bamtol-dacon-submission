/**
 * series.ts — 차트 series 산출기. lib/metrics/* 와 마지막 시점 일치 확인.
 */

import { describe, expect, it } from "vitest";
import { computeBbands } from "../metrics/bbands";
import { computeMacd } from "../metrics/macd";
import { computeRsi } from "../metrics/rsi";
import { computeStoch } from "../metrics/stoch";
import {
  bbandsSeries,
  emaPadded,
  macdSeries,
  rsiSeries,
  smaPadded,
  stochSeries,
  type Bar,
} from "./series";

const closes = [
  100, 101, 102, 103, 102, 104, 105, 106, 105, 107, 108, 109, 110, 109, 111,
  112, 113, 112, 114, 115, 116, 117, 116, 118, 119, 120, 119, 121, 122, 123,
];

describe("smaPadded", () => {
  it("워밍업 구간은 null이고 길이는 입력과 동일", () => {
    const out = smaPadded(closes, 5);
    expect(out).toHaveLength(closes.length);
    expect(out.slice(0, 4).every((v) => v === null)).toBe(true);
    expect(out[4]).not.toBeNull();
  });

  it("입력이 부족하면 전부 null", () => {
    const out = smaPadded([1, 2], 5);
    expect(out).toEqual([null, null]);
  });

  it("마지막 값은 마지막 N의 평균", () => {
    const out = smaPadded(closes, 5);
    const tail5 = closes.slice(-5);
    const expected = tail5.reduce((a, b) => a + b, 0) / 5;
    expect(out[out.length - 1]).toBeCloseTo(expected, 9);
  });
});

describe("emaPadded", () => {
  it("길이 = 입력, 워밍업 null, 첫 값은 SMA(period)", () => {
    const period = 5;
    const out = emaPadded(closes, period);
    expect(out).toHaveLength(closes.length);
    expect(out.slice(0, period - 1).every((v) => v === null)).toBe(true);
    const initial = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
    expect(out[period - 1]).toBeCloseTo(initial, 9);
  });
});

describe("rsiSeries vs computeRsi", () => {
  it("마지막 값이 metric의 스칼라 RSI와 일치", () => {
    const series = rsiSeries(closes, 14);
    const last = series[series.length - 1];
    const scalar = computeRsi(closes, 14);
    expect(last).not.toBeNull();
    expect(last as number).toBeCloseTo(scalar, 9);
  });

  it("워밍업(첫 14)은 null", () => {
    const series = rsiSeries(closes, 14);
    expect(series.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(series[14]).not.toBeNull();
  });
});

describe("macdSeries vs computeMacd", () => {
  it("마지막 값이 metric의 스칼라 MACD와 일치", () => {
    const longCloses: number[] = [];
    for (let i = 0; i < 60; i++) longCloses.push(100 + Math.sin(i / 3) * 5 + i * 0.3);
    const series = macdSeries(longCloses, 12, 26, 9);
    const last = series[series.length - 1];
    const scalar = computeMacd(longCloses, 12, 26, 9);
    expect(last).not.toBeNull();
    if (last) {
      expect(last.macd).toBeCloseTo(scalar.macd, 6);
      expect(last.signal).toBeCloseTo(scalar.signal, 6);
      expect(last.hist).toBeCloseTo(scalar.histogram, 6);
    }
  });

  it("워밍업 경계 — 34봉이면 첫 signal 1점, 35봉이면 2점 (off-by-one 방어)", () => {
    const make = (n: number) =>
      Array.from({ length: n }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.3);
    const s34 = macdSeries(make(34), 12, 26, 9);
    const s35 = macdSeries(make(35), 12, 26, 9);
    expect(s34.filter((v) => v !== null).length).toBe(1);
    expect(s35.filter((v) => v !== null).length).toBe(2);
  });
});

describe("stochSeries vs computeStoch", () => {
  it("마지막 값이 metric의 스칼라 STOCH와 일치", () => {
    const bars: Bar[] = [];
    for (let i = 0; i < 40; i++) {
      const c = 100 + Math.sin(i / 4) * 8 + i * 0.2;
      bars.push({ open: c - 1, high: c + 2, low: c - 2, close: c });
    }
    const series = stochSeries(bars, 14, 3, 3);
    const last = series[series.length - 1];
    const scalar = computeStoch(bars, 14, 3, 3);
    expect(last).not.toBeNull();
    if (last) {
      expect(last.k).toBeCloseTo(scalar.k, 6);
      expect(last.d).toBeCloseTo(scalar.d, 6);
    }
  });
});

describe("bbandsSeries vs computeBbands", () => {
  it("마지막 값이 metric의 스칼라 BBAND와 일치", () => {
    const series = bbandsSeries(closes, 20, 2);
    const last = series[series.length - 1];
    const scalar = computeBbands(closes, 20, 2);
    expect(last).not.toBeNull();
    if (last) {
      expect(last.middle).toBeCloseTo(scalar.middle, 9);
      expect(last.upper).toBeCloseTo(scalar.upper, 9);
      expect(last.lower).toBeCloseTo(scalar.lower, 9);
    }
  });

  it("워밍업(첫 19)은 null, 인덱스 19부터 채워짐", () => {
    const series = bbandsSeries(closes, 20, 2);
    expect(series.slice(0, 19).every((v) => v === null)).toBe(true);
    expect(series[19]).not.toBeNull();
  });
});
