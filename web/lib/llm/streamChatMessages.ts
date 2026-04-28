/**
 * Ollama OpenAI 호환 chat completions — 멀티턴 messages 배열 버전.
 *
 * `streamChat`(system + 단일 user) 의 변형. 종목 채팅(Phase 4)이 멀티턴 history를
 * 그대로 messages 배열로 전달할 수 있도록 한다. 동일한 SSE 파서·timeout·abort 체인
 * 정책을 공유한다.
 */

import { parseSseBlock } from "./streamChat";

const DEFAULT_BASE = process.env.LLM_BASE ?? "http://localhost:11434/v1";
const DEFAULT_MODEL =
  process.env.LLM_MODEL_A9 ?? process.env.LLM_MODEL ?? "gemma3:27b";
const DEFAULT_TIMEOUT = Number(process.env.LLM_TIMEOUT_MS ?? 30_000);

const DONE_SENTINEL = " __DONE__";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type StreamChatMessagesArgs = {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  signal?: AbortSignal;
  config?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    apiKey?: string;
    temperature?: number;
    maxTokens?: number;
  };
};

export async function* streamChatMessages(
  args: StreamChatMessagesArgs,
): AsyncGenerator<string, void, unknown> {
  const cfg = {
    baseUrl: args.config?.baseUrl ?? DEFAULT_BASE,
    model: args.config?.model ?? DEFAULT_MODEL,
    timeoutMs: args.config?.timeoutMs ?? DEFAULT_TIMEOUT,
    apiKey: args.config?.apiKey ?? "ollama",
    temperature: args.config?.temperature ?? 0.4,
    maxTokens: args.config?.maxTokens ?? 800,
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
  if (args.signal) {
    if (args.signal.aborted) ctrl.abort();
    else args.signal.addEventListener("abort", () => ctrl.abort(), { once: true });
  }

  const messages: ChatMessage[] = [
    { role: "system", content: args.system },
    ...args.messages,
  ];

  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: cfg.temperature,
        stream: true,
        max_tokens: cfg.maxTokens,
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }

  if (!res.ok || !res.body) {
    clearTimeout(timer);
    const body = await res.text().catch(() => "");
    throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 2);
        const token = parseSseBlock(block);
        if (token === DONE_SENTINEL) return;
        if (token != null && token.length > 0) yield token;
      }
    }
    const tail = parseSseBlock(buffer);
    if (tail != null && tail !== DONE_SENTINEL && tail.length > 0) yield tail;
  } finally {
    clearTimeout(timer);
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
