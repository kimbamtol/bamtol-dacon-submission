import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSseBlock, streamChat, __test } from "./streamChat";

describe("parseSseBlock", () => {
  it("parses single delta block", () => {
    const block = `data: {"choices":[{"delta":{"content":"안녕"}}]}`;
    expect(parseSseBlock(block)).toBe("안녕");
  });

  it("accumulates multiple data lines in one block", () => {
    const block = [
      `data: {"choices":[{"delta":{"content":"하"}}]}`,
      `data: {"choices":[{"delta":{"content":"이"}}]}`,
    ].join("\n");
    expect(parseSseBlock(block)).toBe("하이");
  });

  it("handles [DONE] sentinel", () => {
    expect(parseSseBlock("data: [DONE]")).toBe(__test.DONE_SENTINEL);
  });

  it("ignores non-data lines (comments, retry)", () => {
    const block = [
      ":: heartbeat",
      "retry: 5000",
      `data: {"choices":[{"delta":{"content":"x"}}]}`,
    ].join("\n");
    expect(parseSseBlock(block)).toBe("x");
  });

  it("returns null for blocks with no data line", () => {
    expect(parseSseBlock(":: heartbeat")).toBeNull();
  });

  it("skips malformed JSON lines but keeps good ones", () => {
    const block = [
      `data: {bad json`,
      `data: {"choices":[{"delta":{"content":"ok"}}]}`,
    ].join("\n");
    expect(parseSseBlock(block)).toBe("ok");
  });

  it("returns empty string when delta has no content (role-only first chunk)", () => {
    const block = `data: {"choices":[{"delta":{"role":"assistant"}}]}`;
    expect(parseSseBlock(block)).toBe("");
  });
});

describe("streamChat — fetch mocking", () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("yields tokens from SSE stream", async () => {
    const chunks = [
      `data: {"choices":[{"delta":{"content":"hello "}}]}\n\n`,
      `data: {"choices":[{"delta":{"content":"world"}}]}\n\n`,
      `data: [DONE]\n\n`,
    ];
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const c of chunks) controller.enqueue(encoder.encode(c));
        controller.close();
      },
    });
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      body,
      text: () => Promise.resolve(""),
    });

    const out: string[] = [];
    for await (const t of streamChat({ system: "s", user: "u" })) {
      out.push(t);
    }
    expect(out).toEqual(["hello ", "world"]);
  });

  it("handles split SSE chunks across boundaries", async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        // 첫 청크는 SSE 라인 절반만
        controller.enqueue(
          encoder.encode(`data: {"choices":[{"delta":{"content":"안녕"}}]}\n`),
        );
        controller.enqueue(encoder.encode("\n"));
        controller.enqueue(
          encoder.encode(
            `data: {"choices":[{"delta":{"content":"세계"}}]}\n\ndata: [DONE]\n\n`,
          ),
        );
        controller.close();
      },
    });
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      body,
      text: () => Promise.resolve(""),
    });
    const out: string[] = [];
    for await (const t of streamChat({ system: "s", user: "u" })) {
      out.push(t);
    }
    expect(out.join("")).toBe("안녕세계");
  });

  it("throws on non-OK HTTP", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      body: null,
      text: () => Promise.resolve("server boom"),
    });
    await expect(async () => {
      for await (const token of streamChat({ system: "s", user: "u" })) {
        void token;
        // drain
      }
    }).rejects.toThrow(/HTTP 500/);
  });
});
