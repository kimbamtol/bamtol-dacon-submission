/**
 * INDICATOR_REGISTRY — 카탈로그 + 검증 가드.
 */

import { describe, expect, it } from "vitest";
import {
  INDICATOR_IDS,
  INDICATOR_REGISTRY,
  isIndicatorId,
  type IndicatorId,
} from "./registry";
import type { Bar } from "./series";

const sampleBars: Bar[] = Array.from({ length: 80 }, (_, i) => {
  const c = 100 + Math.sin(i / 5) * 6 + i * 0.4;
  return { open: c - 0.5, high: c + 1, low: c - 1.2, close: c };
});

describe("INDICATOR_REGISTRY", () => {
  it("ID 6종 노출 + scope 분류", () => {
    expect(INDICATOR_IDS).toHaveLength(6);
    const overlay = INDICATOR_IDS.filter((id) => INDICATOR_REGISTRY[id].scope === "overlay");
    const subpane = INDICATOR_IDS.filter((id) => INDICATOR_REGISTRY[id].scope === "subpane");
    expect(overlay.sort()).toEqual(["BBAND", "MA20", "MA60"]);
    expect(subpane.sort()).toEqual(["MACD", "RSI", "STOCH"]);
  });

  it("isIndicatorId — registry 등록 ID만 통과", () => {
    expect(isIndicatorId("MA20")).toBe(true);
    expect(isIndicatorId("RSI")).toBe(true);
    expect(isIndicatorId("__proto__")).toBe(false); // hasOwnProperty 가드
    expect(isIndicatorId("UNKNOWN")).toBe(false);
    expect(isIndicatorId("")).toBe(false);
  });

  it.each(INDICATOR_IDS)("[%s] compute 결과 길이 = bars.length, 각 line.key 존재 또는 null", (id: IndicatorId) => {
    const spec = INDICATOR_REGISTRY[id];
    const out = spec.compute(sampleBars);
    expect(out).toHaveLength(sampleBars.length);

    // 마지막 시점은 (충분한 길이 80봉 가정) 모든 line.key 가 채워져 있어야 한다
    const last = out[out.length - 1];
    expect(last).not.toBeNull();
    if (last) {
      for (const line of spec.lines) {
        expect(typeof last[line.key]).toBe("number");
        expect(Number.isFinite(last[line.key])).toBe(true);
      }
    }
  });

  it("BBAND middle = MA20 ma — 동일 시점 동일 값", () => {
    const ma20 = INDICATOR_REGISTRY.MA20.compute(sampleBars);
    const bb = INDICATOR_REGISTRY.BBAND.compute(sampleBars);
    const lastMa = ma20[ma20.length - 1]?.ma;
    const lastBbMid = bb[bb.length - 1]?.middle;
    expect(lastMa).toBeDefined();
    expect(lastBbMid).toBeDefined();
    expect(lastBbMid).toBeCloseTo(lastMa as number, 9);
  });

  it("RSI 마지막 값 ∈ [0, 100]", () => {
    const out = INDICATOR_REGISTRY.RSI.compute(sampleBars);
    const last = out[out.length - 1]?.rsi;
    expect(last).toBeDefined();
    expect(last as number).toBeGreaterThanOrEqual(0);
    expect(last as number).toBeLessThanOrEqual(100);
  });
});
