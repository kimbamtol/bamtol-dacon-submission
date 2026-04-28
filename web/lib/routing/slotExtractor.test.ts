import { describe, expect, it } from "vitest";
import {
  buildSlots,
  decideCompareType,
  extractDirection,
  extractMetrics,
  extractPeriod,
  extractStrategies,
  extractTopN,
} from "./slotExtractor";

describe("extractPeriod", () => {
  it("1주 → 1W", () => expect(extractPeriod("최근 1주")).toBe("1W"));
  it("1개월 → 1M", () => expect(extractPeriod("1개월")).toBe("1M"));
  it("30일 → 30D", () => expect(extractPeriod("30일 추세")).toBe("30D"));
  it("3개월 → 3M", () => expect(extractPeriod("3개월")).toBe("3M"));
  it("1년 → 1Y", () => expect(extractPeriod("1년간")).toBe("1Y"));
  it("전체 → ALL", () => expect(extractPeriod("전체 기간")).toBe("ALL"));
  it("none → null", () => expect(extractPeriod("아무 말")).toBeNull());
});

describe("extractMetrics", () => {
  it("샤프 → SHARPE", () => expect(extractMetrics("샤프 좋은")).toEqual(["SHARPE"]));
  it("MDD + 변동성 다중", () =>
    expect(extractMetrics("MDD 낮고 변동성 작은").sort()).toEqual(["MDD", "VOL"]));
  it("승률 → WIN_RATE", () => expect(extractMetrics("승률 높은")).toEqual(["WIN_RATE"]));
  it("none → []", () => expect(extractMetrics("그냥 추천")).toEqual([]));
});

describe("extractDirection", () => {
  it("낮은 → ASC", () => expect(extractDirection("변동성 낮은")).toBe("ASC"));
  it("높은 → DESC", () => expect(extractDirection("샤프 높은")).toBe("DESC"));
  it("default DESC", () => expect(extractDirection("그냥")).toBe("DESC"));
});

describe("extractTopN", () => {
  it("톱5 → 5", () => expect(extractTopN("톱5 보여줘")).toBe(5));
  it("top 10 → 10", () => expect(extractTopN("top 10")).toBe(10));
  it("상위 3 → 3", () => expect(extractTopN("상위 3")).toBe(3));
  it("3개 추천 → 3", () => expect(extractTopN("3개 추천")).toBe(3));
  it("범위 외 → null", () => expect(extractTopN("톱100")).toBeNull());
  it("없음 → null", () => expect(extractTopN("그냥")).toBeNull());
});

describe("extractStrategies", () => {
  it("모멘텀 전략 → momentum", () =>
    expect(extractStrategies("모멘텀 전략 비교")).toEqual(["momentum"]));
  it("다중", () =>
    expect(extractStrategies("모멘텀 전략 vs 가치 전략").sort()).toEqual([
      "momentum",
      "value",
    ]));
});

describe("decideCompareType", () => {
  it("tickers≥2 → stock", () =>
    expect(decideCompareType(["005930", "000660"], [], 0)).toBe("stock"));
  it("strategies≥2 → strategy", () =>
    expect(decideCompareType([], ["momentum", "value"], 0)).toBe("strategy"));
  it("sectors≥2 → sector", () =>
    expect(decideCompareType([], [], 2)).toBe("sector"));
  it("none → null", () =>
    expect(decideCompareType(["005930"], [], 0)).toBeNull());
});

describe("buildSlots — §5.3 defaults", () => {
  it("I1 default: 3M + RSI/MDD/VOL", () => {
    const r = buildSlots("삼성전자 어때", "I1");
    expect(r.slots.period).toBe("3M");
    expect(r.slots.metric).toEqual(["RSI", "MDD", "VOL"]);
    expect(r.slots.tickers).toEqual(["005930"]);
  });

  it("I2 default: 1Y + SHARPE", () => {
    const r = buildSlots("좋은 전략 추천", "I2");
    expect(r.slots.period).toBe("1Y");
    expect(r.slots.metric).toEqual(["SHARPE"]);
  });

  it("I3 default: 1W + RETURN", () => {
    const r = buildSlots("오늘 시장", "I3");
    expect(r.slots.period).toBe("1W");
    expect(r.slots.metric).toEqual(["RETURN"]);
  });

  it("I4 default: 3M + MDD/VOL/SHARPE", () => {
    const r = buildSlots("내 포트폴리오 (삼성전자, SK하이닉스, 셀트리온) 위험해", "I4");
    expect(r.slots.period).toBe("3M");
    expect(r.slots.metric.sort()).toEqual(["MDD", "SHARPE", "VOL"]);
  });

  it("I5 default: 3M + RSI/MACD", () => {
    const r = buildSlots("삼성전자 살까", "I5");
    expect(r.slots.period).toBe("3M");
    expect(r.slots.metric.sort()).toEqual(["MACD", "RSI"]);
  });

  it("I6 stock: 3M + RETURN/VOL, compare_type=stock", () => {
    const r = buildSlots("삼성전자 vs SK하이닉스", "I6");
    expect(r.slots.compare_type).toBe("stock");
    expect(r.slots.period).toBe("3M");
    expect(r.slots.metric.sort()).toEqual(["RETURN", "VOL"]);
  });

  it("I6 strategy: 1Y + SHARPE/MDD", () => {
    const r = buildSlots("모멘텀 전략 vs 가치 전략", "I6");
    expect(r.slots.compare_type).toBe("strategy");
    expect(r.slots.period).toBe("1Y");
    expect(r.slots.metric.sort()).toEqual(["MDD", "SHARPE"]);
  });

  it("I6 sector: 1W + RETURN", () => {
    const r = buildSlots("반도체 vs 바이오 어느 쪽이 강해", "I6");
    expect(r.slots.compare_type).toBe("sector");
    expect(r.slots.period).toBe("1W");
    expect(r.slots.metric).toEqual(["RETURN"]);
  });

  it("explicit period overrides default", () => {
    const r = buildSlots("삼성전자 1년 어때", "I1");
    expect(r.slots.period).toBe("1Y");
  });

  it("explicit metric overrides default", () => {
    const r = buildSlots("삼성전자 샤프 어때", "I1");
    expect(r.slots.metric).toEqual(["SHARPE"]);
  });

  it("direction=ASC for 변동성 낮은 전략 (I2)", () => {
    const r = buildSlots("변동성 낮은 전략 추천", "I2");
    expect(r.slots.direction).toBe("ASC");
    expect(r.slots.metric).toEqual(["VOL"]);
  });
});

describe("buildSlots — reclassify / R-6", () => {
  it("I1 with no ticker → reclassify=I7", () => {
    const r = buildSlots("아무거나 어때", "I1");
    expect(r.reclassify).toBe("I7");
    expect(r.reclassifyReason).toBe("no_ticker_for_diagnosis");
  });

  it("I1 with all rejected → reclassify=I7", () => {
    const r = buildSlots("999999 어때", "I1");
    expect(r.reclassify).toBe("I7");
    expect(r.reclassifyReason).toBe("all_tickers_out_of_universe");
  });

  it("R-6 universe-only-rejected applies to I5 too", () => {
    const r = buildSlots("999999 살까", "I5");
    expect(r.reclassify).toBe("I7");
  });

  it("R-6 universe-only-rejected applies to I4 too", () => {
    const r = buildSlots("999999 888888 위험해", "I4");
    expect(r.reclassify).toBe("I7");
  });

  it("R-6 also forces I7 for I2/I3 when only rejected tickers (sav §8 R-6)", () => {
    expect(buildSlots("999999 시장", "I3").reclassify).toBe("I7");
    expect(buildSlots("999999 전략 추천", "I2").reclassify).toBe("I7");
  });

  it("R-6 does NOT force I7 for I3 with NO ticker mention", () => {
    // ticker 의도 자체가 없는 시장 질문은 R-6 미발동
    const r = buildSlots("오늘 시장", "I3");
    expect(r.reclassify).toBeNull();
  });

  it("I1 with 2 tickers → reclassify=I6", () => {
    const r = buildSlots("삼성전자 SK하이닉스 어때", "I1");
    expect(r.reclassify).toBe("I6");
  });

  it("partial rejected → notice + continue", () => {
    const r = buildSlots("삼성전자 999999 어때", "I1");
    expect(r.reclassify).toBeNull();
    expect(r.notices.some((n) => n.includes("999999"))).toBe(true);
    expect(r.slots.tickers).toEqual(["005930"]);
    expect(r.slots.rejected_tickers).toEqual(["999999"]);
  });

  it("I4 with <2 tickers → BLOCK_A9", () => {
    const r = buildSlots("내 포트폴리오 (삼성전자만 있음) 위험해", "I4");
    expect(r.reclassify).toBe("BLOCK_A9");
    expect(r.notices.some((n) => n.includes("최소 2종목"))).toBe(true);
  });

  it("I6 with cardinality < 2 → BLOCK_A9", () => {
    const r = buildSlots("삼성전자 비교", "I6");
    expect(r.reclassify).toBe("BLOCK_A9");
    expect(r.notices.some((n) => n.includes("2개 이상"))).toBe(true);
  });

  it("I5 ticker 0 → reclassify=I3", () => {
    const r = buildSlots("지금 사도 돼", "I5");
    expect(r.reclassify).toBe("I3");
  });
});
