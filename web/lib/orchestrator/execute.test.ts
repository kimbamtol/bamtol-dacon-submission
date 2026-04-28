/**
 * Tool executor 통합 테스트 — RoutingResult 받아 실 도구 실행 후 결과 검증.
 *
 * Snapshot OHLCV는 시드 고정이라 결과도 결정적. 단 합성 데이터의 정확한 수치는
 * 시연 외부 — 본 테스트는 형태(shape)와 의미(metric 정의 정합)만 검증.
 */

import { describe, expect, it } from "vitest";
import { route } from "../routing/router";
import { executeTools } from "./execute";

const NO_LLM = { llm: false } as const;

async function run(question: string) {
  const r = await route(question, NO_LLM);
  return { result: r, results: executeTools(r) };
}

describe("executeTools — I1 STOCK_DIAGNOSIS", () => {
  it("emits results for c1 (metadata) c2 (ohlcv) c3 (calcIndicator) c4 (universe ohlcv)", async () => {
    const { result, results } = await run("삼성전자 어때");
    for (const c of result.tool_calls) {
      expect(c.call_id in results).toBe(true);
    }
    const md = results["c1"] as { items: Array<{ ticker: string; name?: string }> };
    expect(md.items[0].ticker).toBe("005930");
    expect(md.items[0].name).toBe("삼성전자");
  });

  it("calcIndicator returns RSI/MDD/VOL numeric values", async () => {
    const { results } = await run("삼성전자 어때");
    type CalcRow = {
      values: {
        RSI?: { value: number };
        MDD?: { value: number };
        VOL?: { value: number };
      };
    };
    const calc = results["c3"] as { items: CalcRow[] };
    const samsung = calc.items[0];
    expect(samsung.values.RSI?.value).toBeGreaterThanOrEqual(0);
    expect(samsung.values.RSI?.value).toBeLessThanOrEqual(100);
    expect(samsung.values.MDD?.value).toBeLessThanOrEqual(0); // MDD ≤ 0
    expect(samsung.values.VOL?.value).toBeGreaterThan(0);
  });
});

describe("executeTools — I3 MARKET_OVERVIEW", () => {
  it("getMarketIndex + getSectorHeatmap + findOutliers all execute", async () => {
    const { result, results } = await run("오늘 시장");
    expect(result.intent).toBe("I3");
    for (const c of result.tool_calls) {
      expect(c.call_id in results).toBe(true);
    }
    const idx = results["c1"] as {
      kospi: Array<{ close: number }>;
      summary: { kospi_return: number };
    };
    expect(Array.isArray(idx.kospi)).toBe(true);
    expect(idx.kospi.length).toBeGreaterThan(0);
    expect(typeof idx.summary.kospi_return).toBe("number");
  });

  it("findOutliers returns groups + n_scope", async () => {
    const { results } = await run("오늘 시장");
    const fo = results["c3"] as { groups: Array<{ n_scope: number }> };
    expect(fo.groups.length).toBeGreaterThan(0);
    expect(fo.groups[0].n_scope).toBeGreaterThan(0);
  });
});

describe("executeTools — I4 PORTFOLIO_RISK", () => {
  it("correlation matrix returned", async () => {
    const { result, results } = await run(
      "내 포트폴리오 (삼성전자, SK하이닉스, 셀트리온) 위험해",
    );
    expect(result.intent).toBe("I4");
    const corr = results["c3"] as {
      matrix?: number[][];
      tickers?: string[];
      error?: string;
    };
    if (corr.error) {
      throw new Error(`correlation failed: ${corr.error}`);
    }
    expect(corr.matrix?.length).toBe(3);
    expect(corr.tickers?.length).toBe(3);
    // 대각선은 1.0 ± 1e-6 — V5 assert가 도구 내부에서 통과
    for (let i = 0; i < 3; i++) {
      expect(corr.matrix![i][i]).toBeCloseTo(1.0, 6);
    }
  });
});

describe("executeTools — I6 sector compare", () => {
  it("getSectorAggregate + getSectorHeatmap return sector lists", async () => {
    const { result, results } = await run("반도체 vs 바이오 어느 게 강해");
    expect(result.intent).toBe("I6");
    expect(result.slots.compare_type).toBe("sector");
    const agg = results["c1"] as { sectors: Array<{ value: number }> };
    expect(agg.sectors.length).toBeGreaterThan(0);
  });
});

describe("executeTools — I7 OUT_OF_SCOPE", () => {
  it("no tool calls → empty results", async () => {
    const { result, results } = await run("비트코인 살까");
    expect(result.intent).toBe("I7");
    expect(Object.keys(results)).toEqual([]);
  });
});

describe("executeTools — error handling", () => {
  it("partial reject — tickers slot already filtered, no error in results", async () => {
    const { results } = await run("삼성전자 999999 어때");
    // I1 진행 — c1 metadata는 005930만 들어감
    const md = results["c1"] as { items: Array<{ ticker: string }> };
    expect(md.items.length).toBe(1);
    expect(md.items[0].ticker).toBe("005930");
  });
});
