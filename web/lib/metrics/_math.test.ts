import { describe, it, expect } from "vitest";
import {
  mean,
  sampleStdev,
  dailyReturns,
  ema,
  smaSeries,
  median,
  mad,
  quartiles,
  pearson,
} from "./_math";

describe("mean", () => {
  it("[1,2,3,4,5] → 3", () => {
    expect(mean([1, 2, 3, 4, 5])).toBe(3);
  });
  it("음수 포함 → 0", () => {
    expect(mean([-1, 1])).toBe(0);
  });
  it("빈 배열 → throws", () => {
    expect(() => mean([])).toThrow(/empty/);
  });
});

describe("sampleStdev (Bessel n-1)", () => {
  // 잘 알려진 표본 — Wikipedia "sample standard deviation"
  it("[2,4,4,4,5,5,7,9] → ~2.138 (n=8 sample stdev)", () => {
    expect(sampleStdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138089, 5);
  });
  it("동일 값 → 0", () => {
    expect(sampleStdev([5, 5, 5, 5])).toBe(0);
  });
  it("n<2 → throws", () => {
    expect(() => sampleStdev([1])).toThrow(/at least 2/);
  });
});

describe("dailyReturns", () => {
  it("[100, 110, 99] → [0.10, -0.10]", () => {
    const r = dailyReturns([100, 110, 99]);
    expect(r).toHaveLength(2);
    expect(r[0]).toBeCloseTo(0.1, 6);
    expect(r[1]).toBeCloseTo(-0.1, 6);
  });
  it("길이 = prices.length - 1", () => {
    expect(dailyReturns([1, 2, 3, 4, 5])).toHaveLength(4);
  });
  it("n<2 → throws", () => {
    expect(() => dailyReturns([100])).toThrow(/at least 2/);
  });
  it("0 이전가 → throws", () => {
    expect(() => dailyReturns([0, 100])).toThrow(/zero price/);
  });
});

describe("ema (α = 2/(p+1), 초기 SMA)", () => {
  it("상수 → 모두 동일", () => {
    const r = ema([5, 5, 5, 5, 5], 3);
    expect(r).toEqual([5, 5, 5]);
  });
  it("초기값은 SMA of first `period`", () => {
    const r = ema([1, 2, 3, 4, 5], 3);
    expect(r[0]).toBe(2); // (1+2+3)/3
  });
  it("두 번째 EMA = α × 4 + (1-α) × 2 (period=3, α=0.5)", () => {
    const r = ema([1, 2, 3, 4, 5], 3);
    expect(r[1]).toBeCloseTo(0.5 * 4 + 0.5 * 2, 6); // 3
  });
  it("길이 = N − period + 1", () => {
    expect(ema([1, 2, 3, 4, 5, 6, 7], 3)).toHaveLength(5);
  });
  it("insufficient → throws", () => {
    expect(() => ema([1, 2], 3)).toThrow(/needs/);
  });
});

describe("smaSeries (rolling window mean)", () => {
  it("[1,2,3,4,5] period 3 → [2,3,4]", () => {
    expect(smaSeries([1, 2, 3, 4, 5], 3)).toEqual([2, 3, 4]);
  });
  it("상수 → 상수", () => {
    expect(smaSeries([7, 7, 7, 7], 2)).toEqual([7, 7, 7]);
  });
  it("길이 = N − period + 1", () => {
    expect(smaSeries([1, 2, 3, 4, 5, 6], 4)).toHaveLength(3);
  });
  it("insufficient → throws", () => {
    expect(() => smaSeries([1, 2], 3)).toThrow(/needs/);
  });
});

describe("median", () => {
  it("[1,2,3,4,5] → 3 (홀수)", () => {
    expect(median([1, 2, 3, 4, 5])).toBe(3);
  });
  it("[1,2,3,4] → 2.5 (짝수 평균)", () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
  it("정렬되지 않은 입력 자동 정렬", () => {
    expect(median([5, 1, 3, 2, 4])).toBe(3);
  });
  it("빈 배열 → throws", () => {
    expect(() => median([])).toThrow(/empty/);
  });
});

describe("mad", () => {
  it("[1,2,3,4,5] → 1 (median=3, |devs|=[2,1,0,1,2], median=1)", () => {
    expect(mad([1, 2, 3, 4, 5])).toBe(1);
  });
  it("상수 → 0", () => {
    expect(mad([7, 7, 7, 7])).toBe(0);
  });
});

describe("quartiles (R method 7 — 선형 보간)", () => {
  it("[1..8] → Q1=2.75, Q3=6.25, IQR=3.5", () => {
    const r = quartiles([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(r.q1).toBeCloseTo(2.75, 6);
    expect(r.q3).toBeCloseTo(6.25, 6);
    expect(r.iqr).toBeCloseTo(3.5, 6);
  });
  it("상수 → IQR=0", () => {
    expect(quartiles([5, 5, 5, 5]).iqr).toBe(0);
  });
});

describe("pearson", () => {
  it("동일 시리즈 → 1.0", () => {
    expect(pearson([1, 2, 3, 4, 5], [1, 2, 3, 4, 5])).toBeCloseTo(1, 6);
  });
  it("역방향 → -1.0", () => {
    expect(pearson([1, 2, 3, 4, 5], [5, 4, 3, 2, 1])).toBeCloseTo(-1, 6);
  });
  it("스칼라 변환 invariant — y = 2x + 5 → 1.0", () => {
    expect(pearson([1, 2, 3, 4], [7, 9, 11, 13])).toBeCloseTo(1, 6);
  });
  it("zero variance → NaN (silent 0 회피)", () => {
    expect(Number.isNaN(pearson([1, 2, 3], [5, 5, 5]))).toBe(true);
  });
  it("길이 불일치 → throws", () => {
    expect(() => pearson([1, 2, 3], [1, 2])).toThrow(/length mismatch/);
  });
});
