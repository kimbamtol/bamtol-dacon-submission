import { describe, expect, it } from "vitest";
import { summarizeToolResult } from "./toolSummarize";

describe("summarizeToolResult", () => {
  it("rounds floats to 4 decimals", () => {
    const r = summarizeToolResult({ x: 0.123456789 }) as { x: number };
    expect(r.x).toBe(0.1235);
  });

  it("preserves integers", () => {
    const r = summarizeToolResult({ n: 42 }) as { n: number };
    expect(r.n).toBe(42);
  });

  it("truncates arrays > MAX_ARRAY", () => {
    const arr = Array.from({ length: 20 }, (_, i) => i);
    const r = summarizeToolResult({ a: arr }) as { a: unknown[] };
    expect(r.a.length).toBe(6); // 5 + 1 marker
    expect(r.a[5]).toBe("...+15 more");
  });

  it("keeps small arrays intact", () => {
    const r = summarizeToolResult({ a: [1, 2, 3] }) as { a: unknown[] };
    expect(r.a).toEqual([1, 2, 3]);
  });

  it("matrix object → dim + mean_abs_corr", () => {
    const matrix = [
      [1, 0.5, 0.3],
      [0.5, 1, -0.4],
      [0.3, -0.4, 1],
    ];
    const r = summarizeToolResult({ matrix, period: "3M" }) as {
      matrix: { dim: string; mean_abs_corr: number };
    };
    expect(r.matrix.dim).toBe("3x3");
    expect(r.matrix.mean_abs_corr).toBeGreaterThan(0);
  });

  it("OHLCV bars 배열은 첫·끝 + 길이 표시", () => {
    const bars = Array.from({ length: 100 }, (_, i) => ({
      date: `2026-01-${String(i + 1).padStart(2, "0")}`,
      open: 100,
      high: 105,
      low: 95,
      close: 100 + i,
    }));
    const r = summarizeToolResult({ ticker: "005930", bars }) as {
      bars: unknown[];
    };
    expect(r.bars.length).toBe(3); // first + marker + last
    expect(r.bars[1]).toBe("...+98 bars");
  });

  it("nested objects preserved", () => {
    const r = summarizeToolResult({ a: { b: { c: 1.234567 } } }) as {
      a: { b: { c: number } };
    };
    expect(r.a.b.c).toBe(1.2346);
  });

  it("null/undefined preserved", () => {
    expect(summarizeToolResult(null)).toBe(null);
    expect(summarizeToolResult(undefined)).toBe(undefined);
  });
});
