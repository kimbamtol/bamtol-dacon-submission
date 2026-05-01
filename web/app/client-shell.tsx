"use client";

/**
 * ClientShell — 헤더(검색바 + 메타) + 메인 영역 토글 컴포넌트.
 *
 * 두 가지 view 상태:
 *   - "default": 종합 대시보드 (W0~W6) — defaultDashboard prop 렌더
 *   - "answer":  답변 대시보드 — RoutingResult 기반 위젯 + A9 SSE 스트리밍
 *
 * 검색 → POST /api/answer/stream (SSE).
 *   event: routing — RoutingResult + tool_results + timings
 *   event: meta    — { intent, triggers }
 *   event: token   — { text } (다수, A9 점진 렌더)
 *   event: done    — { body, citations, citation_issues, forbidden, fallback, duration_ms }
 *   event: error   — { message }
 *
 * 토큰이 들어오는 즉시 a9_body에 누적 렌더 (한 글자씩 스트리밍 UI).
 * routing payload가 도착하면 위젯 영역도 즉시 렌더.
 *
 * CONCEPT.md 구조4: 첫 진입은 종합, 질문 시 같은 자리가 답변으로 재조립. 검색바·사이드바는 고정.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnswerResponse } from "@/lib/routing/types";
import { AnswerDashboard } from "./answer-dashboard";
import { ChatPanel } from "./chat-panel";

export type A9State = {
  intent?: string;
  triggers: string[];
  body: string;
  done: boolean;
  citations: string[];
  citation_issues: Array<{ kind: string; id?: string; raw?: string }>;
  forbidden: Array<{ rule_id: number; pattern: string; snippet: string }>;
  validation_warnings: string[];
  fallback: boolean;
  duration_ms?: number;
};

const EMPTY_A9: A9State = {
  triggers: [],
  body: "",
  done: false,
  citations: [],
  citation_issues: [],
  forbidden: [],
  validation_warnings: [],
  fallback: false,
};

type View =
  | { kind: "default" }
  | { kind: "loading"; question: string }
  | {
      kind: "answer";
      question: string;
      result: AnswerResponse;
      a9: A9State;
    }
  | { kind: "error"; question: string; message: string };

export function ClientShell({
  defaultDashboard,
}: {
  defaultDashboard: React.ReactNode;
}) {
  const [view, setView] = useState<View>({ kind: "default" });
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const submit = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setView({ kind: "loading", question: trimmed });
    try {
      const res = await fetch("/api/answer/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ question: trimmed }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({} as { error?: string }));
        setView({
          kind: "error",
          question: trimmed,
          message: (errBody as { error?: string }).error ?? `HTTP ${res.status}`,
        });
        return;
      }
      await consumeSse(res.body, ctrl.signal, (ev) => {
        setView((prev) => updateForEvent(prev, trimmed, ev));
      });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setView({
        kind: "error",
        question: trimmed,
        message: e instanceof Error ? e.message : "network_error",
      });
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setView({ kind: "default" });
    setInput("");
    inputRef.current?.focus();
  }, []);

  // ESC → 종합 대시보드 복귀
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && view.kind !== "default") reset();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [view.kind, reset]);

  return (
    <div className="shell-with-chat">
      <div className="shell-main">
        <header className="app-header">
          <input
            ref={inputRef}
            className="search-bar"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit(input);
            }}
            placeholder="무엇을 알아보시겠어요? — 예: 삼성전자 어때?"
            maxLength={200}
          />
          <div className="header-meta">
            {view.kind !== "default" ? (
              <button
                type="button"
                onClick={reset}
                className="reset-btn"
                aria-label="종합 대시보드로 복귀"
              >
                ← 종합
              </button>
            ) : null}
            <span className="pill">한국 50 · 미국 50 · 코인 4</span>
            <span>2026-04-30 · KRW/USD</span>
          </div>
        </header>

        <main className="dashboard">
          {view.kind === "default" ? defaultDashboard : null}
          {view.kind === "loading" ? <LoadingPanel question={view.question} /> : null}
          {view.kind === "answer" ? (
            <AnswerDashboard
              question={view.question}
              result={view.result}
              a9={view.a9}
            />
          ) : null}
          {view.kind === "error" ? (
            <ErrorPanel question={view.question} message={view.message} />
          ) : null}

          <div className="footer-note">
            DESIGN.md v4 · WIDGETS §1 · 2026-04-26 스냅샷 · 본 정보는 투자 자문이 아닙니다 · ESC로 종합 복귀
          </div>
        </main>
      </div>
      <ChatPanel onConfirm={submit} />
    </div>
  );
}

// ── SSE 파서 ─────────────────────────────────────────
type SseEvent =
  | { kind: "routing"; data: AnswerResponse }
  | { kind: "meta"; data: { intent: string; triggers: string[] } }
  | { kind: "token"; data: { text: string } }
  | {
      kind: "done";
      data: Omit<A9State, "body" | "done"> & { body: string };
    }
  | { kind: "error"; data: { message: string } };

async function consumeSse(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onEvent: (ev: SseEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (!signal.aborted) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const ev = parseEventBlock(block);
      if (ev) onEvent(ev);
    }
  }
}

function parseEventBlock(block: string): SseEvent | null {
  let event = "";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!event || !data) return null;
  try {
    const parsed = JSON.parse(data);
    return { kind: event, data: parsed } as SseEvent;
  } catch {
    return null;
  }
}

function updateForEvent(prev: View, question: string, ev: SseEvent): View {
  // routing 이벤트가 첫 진입 — answer view 생성
  if (ev.kind === "routing") {
    return {
      kind: "answer",
      question,
      result: ev.data,
      a9: { ...EMPTY_A9 },
    };
  }
  if (prev.kind !== "answer") return prev;
  if (ev.kind === "meta") {
    return {
      ...prev,
      a9: {
        ...prev.a9,
        intent: ev.data.intent,
        triggers: ev.data.triggers,
      },
    };
  }
  if (ev.kind === "token") {
    return {
      ...prev,
      a9: { ...prev.a9, body: prev.a9.body + ev.data.text },
    };
  }
  if (ev.kind === "done") {
    const d = ev.data as {
      body: string;
      citations?: string[];
      citation_issues?: A9State["citation_issues"];
      forbidden?: A9State["forbidden"];
      validation_warnings?: string[];
      fallback?: boolean;
      duration_ms?: number;
    };
    return {
      ...prev,
      a9: {
        ...prev.a9,
        body: d.body,
        done: true,
        citations: d.citations ?? [],
        citation_issues: d.citation_issues ?? [],
        forbidden: d.forbidden ?? [],
        validation_warnings: d.validation_warnings ?? [],
        fallback: d.fallback ?? false,
        duration_ms: d.duration_ms,
      },
    };
  }
  // error는 done 이전이면 메타에 plug, done 이후면 무시
  return prev;
}

function LoadingPanel({ question }: { question: string }) {
  return (
    <section className="card answer-headline">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">A9</span>AI 분석 진행 중
          <span className="a9-pulse">●</span>
        </div>
        <div className="card-meta">Gemma 4 라이브 · 의도 분류 → 도구 실행 → 본문 합성</div>
      </div>
      <div className="muted">&ldquo;{question}&rdquo;</div>
      <div className="a9-body muted">
        Gemma 4가 의도를 분류하고 위젯을 조립합니다 (보통 2~12초).
      </div>
    </section>
  );
}

function ErrorPanel({
  question,
  message,
}: {
  question: string;
  message: string;
}) {
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>오류
        </div>
        <div className="card-meta">{message}</div>
      </div>
      <div className="muted">
        &ldquo;{question}&rdquo; 처리 중 오류가 발생했습니다. ESC로 돌아가거나 다시
        질문해 주세요.
      </div>
    </section>
  );
}
