import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { synthesizeA9, type SynthEvent } from "./synthesize";
import type { RoutingResult } from "../routing/types";

function r(over: Partial<RoutingResult> = {}): RoutingResult {
  return {
    intent: "I1",
    intent_source: "llm",
    confidence: 0.9,
    slots: {
      tickers: ["005930"],
      strategies: [],
      period: "3M",
      metric: ["RETURN"],
      compare_type: null,
      cardinality: 1,
      direction: "DESC",
      rejected_tickers: [],
      top_n: null,
    },
    tool_calls: [],
    widget_plan: [{ widget_id: "A1" }, { widget_id: "A9" }],
    disclaimer_required: false,
    disclaimer_triggers: [],
    notices: [],
    question_raw: "삼성전자",
    question_normalized: "삼성전자",
    ...over,
  };
}

function mockSseBody(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

describe("synthesizeA9", () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("emits meta → tokens → done in order", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      body: mockSseBody([
        `data: {"choices":[{"delta":{"content":"**헤"}}]}\n\n`,
        `data: {"choices":[{"delta":{"content":"드라인**"}}]}\n\n`,
        `data: [DONE]\n\n`,
      ]),
      text: () => Promise.resolve(""),
    });
    const events: SynthEvent[] = [];
    for await (const ev of synthesizeA9({
      question: "삼성전자",
      result: r(),
      tool_results: {},
    })) {
      events.push(ev);
    }
    const kinds = events.map((e) => e.kind);
    expect(kinds[0]).toBe("meta");
    expect(kinds[kinds.length - 1]).toBe("done");
    expect(kinds.includes("token")).toBe(true);
    const done = events.find((e): e is Extract<SynthEvent, { kind: "done" }> => e.kind === "done");
    expect(done?.body).toBe("**헤드라인**");
    expect(done?.fallback).toBe(false);
  });

  it("falls back to placeholder on Ollama error", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("ECONNREFUSED"),
    );
    const events: SynthEvent[] = [];
    for await (const ev of synthesizeA9({
      question: "x",
      result: r(),
      tool_results: {},
    })) {
      events.push(ev);
    }
    const done = events.find((e): e is Extract<SynthEvent, { kind: "done" }> => e.kind === "done");
    expect(done?.fallback).toBe(true);
    expect(done?.body).toMatch(/AI 해설을 생성할 수 없습니다/);
  });

  it("includes triggers in meta event", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      body: mockSseBody([`data: [DONE]\n\n`]),
      text: () => Promise.resolve(""),
    });
    const events: SynthEvent[] = [];
    for await (const ev of synthesizeA9({
      question: "타이밍",
      result: r({ intent: "I5" }),
      tool_results: {},
    })) {
      events.push(ev);
    }
    const meta = events.find((e): e is Extract<SynthEvent, { kind: "meta" }> => e.kind === "meta");
    expect(meta?.triggers).toContain("T-I5");
  });

  it("done event reports forbidden matches + validation warning", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      body: mockSseBody([
        `data: {"choices":[{"delta":{"content":"지금 사세요."}}]}\n\n`,
        `data: [DONE]\n\n`,
      ]),
      text: () => Promise.resolve(""),
    });
    const events: SynthEvent[] = [];
    for await (const ev of synthesizeA9({
      question: "x",
      result: r(),
      tool_results: {},
    })) {
      events.push(ev);
    }
    const done = events.find((e): e is Extract<SynthEvent, { kind: "done" }> => e.kind === "done");
    expect(done?.forbidden.length).toBeGreaterThan(0);
    expect(done?.validation_warnings).toContain("forbidden_expression");
  });

  it("low citation rate triggers validation warning (C1, M-2)", async () => {
    // 단언 5문장 모두 인용 없음 → 부착률 0%
    const body =
      "삼성전자는 좋습니다. 추세가 양호합니다. 변동성이 낮습니다. 성장성이 보입니다. 매력적입니다.";
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      body: mockSseBody([
        `data: {"choices":[{"delta":{"content":${JSON.stringify(body)}}}]}\n\n`,
        `data: [DONE]\n\n`,
      ]),
      text: () => Promise.resolve(""),
    });
    const events: SynthEvent[] = [];
    for await (const ev of synthesizeA9({
      question: "x",
      result: r(),
      tool_results: {},
    })) {
      events.push(ev);
    }
    const done = events.find((e): e is Extract<SynthEvent, { kind: "done" }> => e.kind === "done");
    expect(done?.validation_warnings).toContain("low_citation_rate");
  });
});
