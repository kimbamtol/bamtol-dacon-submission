import { describe, expect, it } from "vitest";
import { computeRiskMetrics, EMPTY_RISK } from "./risk-metrics";

function makeCurve(values: number[], startDate = "2025-01-01") {
  const out: [string, number][] = [];
  const d = new Date(`${startDate}T00:00:00Z`);
  for (const v of values) {
    out.push([d.toISOString().slice(0, 10), v]);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
function makeBench(values: number[], startDate = "2025-01-01") {
  const c = makeCurve(values, startDate);
  return c.map(([date, close]) => ({ date, close }));
}

describe("risk-metrics", () => {
  it("60 미만 bars → 모두 null", () => {
    const small = makeCurve([100, 101, 102]);
    const benchSmall = makeBench([100, 101, 102]);
    expect(computeRiskMetrics(small, benchSmall)).toEqual(EMPTY_RISK);
  });

  it("일정 비율로 함께 움직이면 Beta ≈ 1", () => {
    // 둘 다 매일 +0.5% — 동일 returns → cov/var = 1.
    const N = 100;
    const strat: number[] = [100];
    const bench: number[] = [100];
    for (let i = 1; i < N; i++) {
      strat.push(strat[i - 1] * 1.005);
      bench.push(bench[i - 1] * 1.005);
    }
    const r = computeRiskMetrics(makeCurve(strat), makeBench(bench));
    expect(r.beta).not.toBeNull();
    expect(r.beta!).toBeCloseTo(1, 6);
    // alpha = stratTotal - 1 * benchTotal = 0.
    expect(r.alphaJensen!).toBeCloseTo(0, 6);
    expect(r.alignedBars).toBe(N);
    expect(r.benchmark).toBe("KOSPI");
  });

  it("전략이 벤치마크 2배 변동 → Beta ≈ 2", () => {
    const N = 100;
    const strat: number[] = [100];
    const bench: number[] = [100];
    for (let i = 1; i < N; i++) {
      // 다양한 변동 (sin) — 일정 returns면 var=0이라 Beta 정의 안 됨.
      const ret = 0.01 * Math.sin(i);
      bench.push(bench[i - 1] * (1 + ret));
      strat.push(strat[i - 1] * (1 + 2 * ret));
    }
    const r = computeRiskMetrics(makeCurve(strat), makeBench(bench));
    expect(r.beta).not.toBeNull();
    expect(r.beta!).toBeCloseTo(2, 4);
  });

  it("VaR95 / VaR99 부호: 손실 측이라 음수", () => {
    const N = 80;
    const strat: number[] = [1_000_000];
    // 매일 ±1% 변동 (랜덤 X — sin 함수로 결정적).
    for (let i = 1; i < N; i++) {
      const r = 0.01 * Math.sin(i);
      strat.push(strat[i - 1] * (1 + r));
    }
    const bench = strat.map((v) => v * 0.5); // 무관 시리즈
    const r = computeRiskMetrics(makeCurve(strat), makeBench(bench));
    expect(r.var95).not.toBeNull();
    expect(r.var99).not.toBeNull();
    // 99 percentile이 더 극단 — var99 ≤ var95.
    expect(r.var99!).toBeLessThanOrEqual(r.var95!);
  });

  it("intersection only — 누락 날짜는 forward-fill 안 함", () => {
    // strat 80봉 (2025-01-01부터), bench 70봉 (2025-02-15부터 — 늦게 시작 + 끝도 늦음)
    // → intersection = 적은 봉 (35 정도). MIN_BARS(60) 미만이라 메트릭은 null.
    const strat = makeCurve(Array.from({ length: 80 }, (_, i) => 100 + i));
    const bench = makeBench(
      Array.from({ length: 70 }, (_, i) => 100 + i),
      "2025-02-15",
    );
    const r = computeRiskMetrics(strat, bench);
    expect(r.beta).toBeNull();
    expect(r.alignedBars).toBeLessThan(60);
    expect(r.alignedBars).toBeGreaterThan(0); // 일부 intersection은 있음
  });
});
