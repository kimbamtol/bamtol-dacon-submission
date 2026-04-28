import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __test, classifyByLlm, parseLlmJson } from "./llmClassifier";

describe("parseLlmJson", () => {
  it("parses pure JSON", () => {
    const r = parseLlmJson('{"intent":"I1","confidence":0.9,"reason":"ok"}');
    expect(r?.intent).toBe("I1");
    expect(r?.confidence).toBe(0.9);
  });

  it("strips code fence", () => {
    const r = parseLlmJson(
      '```json\n{"intent":"I5","confidence":0.7,"reason":"timing"}\n```',
    );
    expect(r?.intent).toBe("I5");
  });

  it("rejects unknown intent", () => {
    expect(
      parseLlmJson('{"intent":"I9","confidence":0.9,"reason":"x"}'),
    ).toBeNull();
  });

  it("rejects out-of-range confidence", () => {
    expect(
      parseLlmJson('{"intent":"I1","confidence":1.5,"reason":"x"}'),
    ).toBeNull();
  });

  it("rejects non-string reason", () => {
    expect(
      parseLlmJson('{"intent":"I1","confidence":0.9,"reason":123}'),
    ).toBeNull();
  });

  it("rejects malformed JSON", () => {
    expect(parseLlmJson("not json")).toBeNull();
  });

  it("rejects prose-prefixed JSON (prompt-injection defense)", () => {
    const r = parseLlmJson(
      '분류 결과: {"intent":"I3","confidence":0.85,"reason":"market"}',
    );
    expect(r).toBeNull();
  });

  it("rejects prose-suffixed JSON", () => {
    const r = parseLlmJson(
      '{"intent":"I3","confidence":0.85,"reason":"market"} 추가 설명...',
    );
    expect(r).toBeNull();
  });

  it("rejects array root", () => {
    expect(parseLlmJson('[{"intent":"I1","confidence":0.9,"reason":"x"}]')).toBeNull();
  });
});

describe("classifyByLlm — fetch mocking", () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function mockResponse(content: string, ok = true, status = 200) {
    return {
      ok,
      status,
      text: () => Promise.resolve(content),
      json: () =>
        Promise.resolve({
          choices: [{ message: { content } }],
        }),
    };
  }

  it("happy path — high confidence I1", async () => {
    fetchMock.mockResolvedValue(
      mockResponse('{"intent":"I1","confidence":0.92,"reason":"단일 종목"}'),
    );
    const r = await classifyByLlm("삼성전자 어때");
    expect(r?.intent).toBe("I1");
    expect(r?.confidence).toBe(0.92);
  });

  it("low confidence → null (caller falls back)", async () => {
    fetchMock.mockResolvedValue(
      mockResponse('{"intent":"I1","confidence":0.3,"reason":"unsure"}'),
    );
    const r = await classifyByLlm("애매한 질문");
    expect(r).toBeNull();
  });

  it("malformed JSON → null", async () => {
    fetchMock.mockResolvedValue(mockResponse("죄송합니다. 분류 못함"));
    expect(await classifyByLlm("뭐든")).toBeNull();
  });

  it("HTTP 500 → null", async () => {
    fetchMock.mockResolvedValue(mockResponse("server down", false, 500));
    expect(await classifyByLlm("뭐든")).toBeNull();
  });

  it("network error → null", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await classifyByLlm("뭐든")).toBeNull();
  });

  it("posts to /chat/completions with system + user message", async () => {
    fetchMock.mockResolvedValue(
      mockResponse('{"intent":"I7","confidence":0.95,"reason":"crypto"}'),
    );
    await classifyByLlm("비트코인 살까");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/chat/completions");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1].role).toBe("user");
    expect(body.messages[1].content).toContain("<<<USER_QUESTION_BEGIN>>>");
    expect(body.messages[1].content).toContain("비트코인 살까");
    expect(body.temperature).toBe(0);
  });

  it("respects custom config", async () => {
    fetchMock.mockResolvedValue(
      mockResponse('{"intent":"I1","confidence":0.9,"reason":"ok"}'),
    );
    await classifyByLlm("삼성", {
      baseUrl: "http://example.com/v1",
      model: "test-model",
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://example.com/v1/chat/completions");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.model).toBe("test-model");
  });

  it("timeout aborts the request → null", async () => {
    // fetch가 timeout보다 오래 걸린다고 가정
    fetchMock.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    );
    const r = await classifyByLlm("뭐든", { timeoutMs: 30 });
    expect(r).toBeNull();
  });
});

describe("MIN_CONFIDENCE constant", () => {
  it("is 0.6 (ROUTING §3.2)", () => {
    expect(__test.MIN_CONFIDENCE).toBe(0.6);
  });
});
