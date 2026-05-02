"use client";

/**
 * GenericChatPanel — 모든 페이지에서 재사용 가능한 SSE 채팅 패널 (R3 Phase 2).
 *
 * 종목 페이지(stock/[code]/chat-panel.tsx) + 전략 페이지(strategies/chat-panel.tsx)의
 * SSE/nonce/abort/textarea/IME 패턴을 그대로 가져와 generic화.
 *
 * 페이지별 차이점은 props로 주입:
 *  - apiPath: "/api/<page>/chat/stream"
 *  - body: 페이지별 추가 파라미터
 *  - parseAction(text, nonce): 페이지별 schema의 parser
 *  - summarizeAction(a): confirmation 카드 요약
 *  - applyAction(a): 사용자 [실행] 클릭 시 dispatch (route push, localStorage 변경 등)
 *  - headerLabel/headerMeta: 모드 구분 ("종목 분석" / "전략 학습" / "시장 큐레이션" 등)
 *  - contextKey: 컨텍스트 변경 시 채팅 reset 트리거
 *  - introMessage / contextSwitchMessage: 인사말 텍스트
 *  - suggestions: 입력 위 자동 추천 칩
 *
 * 액션 union은 페이지마다 다르지만 ParseResult 모양은 동일:
 *   { ok: true; action: T; raw: string } | { ok: false; error: string; raw?: string }
 */

import { stripChatBody as stripActionMarker } from "@/lib/actions/_marker";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChatSize, useChatWidth } from "@/lib/hooks/useChatWidth";
import ReactMarkdown from "react-markdown";

export type GenericParseResult<TAction> =
  | { ok: true; action: TAction; raw: string }
  | { ok: false; error: string; raw?: string };

type Message<TAction> = {
  id: string;
  /** "system"은 컨텍스트 전환 안내 같은 UI 자동 메시지 — AI 답변과 시각적으로 구분. */
  role: "user" | "assistant" | "system";
  text: string;
  display?: string;
  pending?: boolean;
  action?: GenericParseResult<TAction>;
  applied?: "pending" | "applied" | "dismissed";
  forbidden?: number;
  fallback?: boolean;
  duration_ms?: number;
};

type SseDone<TAction> = {
  body: string;
  action: GenericParseResult<TAction>;
  forbidden: string[];
  fallback: boolean;
  duration_ms: number;
};

export type GenericChatPanelProps<TAction extends { kind: string }> = {
  apiPath: string;
  /** 매 fetch 요청에 첨부할 body 필드 (question/history는 자동 추가). */
  body: Record<string, unknown>;
  parseAction: (text: string, nonce: string) => GenericParseResult<TAction>;
  summarizeAction: (a: TAction) => string;
  applyAction: (a: TAction) => void;
  /** "차트 변경 없음" 류 — 노액션 제외할 kind 이름. 기본 "no_action". */
  noActionKind?: string;
  /**
   * 위험 액션 kind — AI가 종목/대상을 자체 선택할 수 있어 자가 발동 위험. 본문이 비면
   * confirmation 카드에서 [실행] 버튼을 비활성화하고 경고 표시 (#15).
   * 예: explore의 "recommend_stock", watchlist의 "add_watch", market의 "recommend_stock".
   * 기본 빈 배열 — 사용자 명시 흐름이 분명한 채널은 본 가드 미적용.
   */
  dangerousKinds?: readonly string[];
  headerLabel: string;
  headerMeta: string;
  /** 컨텍스트 식별자 — 변경 시 채팅 reset. */
  contextKey: string;
  introMessage: string;
  contextSwitchMessage: string;
  suggestions: readonly string[];
  placeholder?: string;
};


function genId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function parseSse(block: string): { event: string; data: unknown } | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (dataLines.length === 0) return null;
  try {
    return { event, data: JSON.parse(dataLines.join("\n")) };
  } catch {
    return null;
  }
}

export function GenericChatPanel<TAction extends { kind: string }>({
  apiPath,
  body,
  parseAction,
  summarizeAction,
  applyAction,
  noActionKind = "no_action",
  dangerousKinds = [],
  headerLabel,
  headerMeta,
  contextKey,
  introMessage,
  contextSwitchMessage,
  suggestions,
  placeholder: customPlaceholder,
}: GenericChatPanelProps<TAction>) {
  const [messages, setMessages] = useState<Message<TAction>[]>(() => [
    {
      id: "intro",
      role: "assistant",
      text: "",
      display: introMessage,
    },
  ]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    // contextSwitch 메시지는 시스템 자동 안내(섹터 필터 변경 등) — assistant 답변과
    // 시각적으로 구분되도록 role "system". UI 노이즈 방지 (#14).
    setMessages([
      {
        id: "intro-" + contextKey,
        role: "system",
        text: "",
        display: contextSwitchMessage,
      },
    ]);
    setInput("");
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, [contextKey, contextSwitchMessage]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    const userMsg: Message<TAction> = {
      id: genId(),
      role: "user",
      text: trimmed,
      display: trimmed,
    };
    const pendingId = genId();
    const pending: Message<TAction> = {
      id: pendingId,
      role: "assistant",
      text: "",
      pending: true,
    };

    const history = messages
      .filter((m) => m.id !== "intro" && !m.id.startsWith("intro-"))
      .filter((m) => !(m.role === "assistant" && m.pending))
      .map((m) => ({
        role: m.role,
        content:
          m.role === "assistant"
            ? m.display || stripActionMarker(m.text)
            : m.text,
      }));

    setMessages((prev) => [...prev, userMsg, pending]);
    setInput("");
    setStreaming(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, history, ...body }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      let nonce: string | null = null;
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buf = "";
      let acc = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n\n")) !== -1) {
          const block = buf.slice(0, nl);
          buf = buf.slice(nl + 2);
          const ev = parseSse(block);
          if (!ev) continue;

          if (ev.event === "meta") {
            const data = ev.data as { nonce?: string };
            if (typeof data.nonce === "string") nonce = data.nonce;
          } else if (ev.event === "token") {
            const data = ev.data as { text?: string };
            if (typeof data.text === "string") {
              acc += data.text;
              const display = stripActionMarker(acc);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === pendingId ? { ...m, text: acc, display } : m,
                ),
              );
            }
          } else if (ev.event === "done") {
            const data = ev.data as SseDone<TAction>;
            // 클라이언트 재검증 (defense-in-depth)
            let action: GenericParseResult<TAction> = data.action;
            if (typeof nonce === "string") {
              const reparsed = parseAction(data.body, nonce);
              if (!reparsed.ok || !data.action.ok) {
                action = reparsed;
              } else if (
                JSON.stringify(reparsed.action) !==
                JSON.stringify(data.action.action)
              ) {
                action = { ok: false, error: "marker_mismatch" };
              } else {
                action = reparsed;
              }
            } else {
              action = { ok: false, error: "marker_mismatch" };
            }
            const display = stripActionMarker(data.body);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === pendingId
                  ? {
                      ...m,
                      pending: false,
                      text: data.body,
                      display,
                      action,
                      forbidden: data.forbidden.length,
                      fallback: data.fallback,
                      duration_ms: data.duration_ms,
                      applied:
                        action.ok && action.action.kind !== noActionKind
                          ? "pending"
                          : undefined,
                    }
                  : m,
              ),
            );
          }
        }
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === pendingId
              ? {
                  ...m,
                  pending: false,
                  display: m.display ? `${m.display.trim()} (중단됨)` : "(중단됨)",
                  text: "",
                }
              : m,
          ),
        );
      } else {
        const message = e instanceof Error ? e.message : String(e);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === pendingId
              ? {
                  ...m,
                  pending: false,
                  display: `요청 실패: ${message}`,
                  text: "",
                }
              : m,
          ),
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function applyMessage(msgId: string, action: TAction) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: "applied" } : m)),
    );
    applyAction(action);
  }
  function dismissMessage(msgId: string) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: "dismissed" } : m)),
    );
  }

  const placeholder = useMemo(
    () =>
      streaming ? "응답 받는 중…" : customPlaceholder ?? "예: 어떻게 도와드릴까요?",
    [streaming, customPlaceholder],
  );

  return (
    <div className="card stock-chat-card chat-panel generic-chat-panel">
      <ChatResizeBar />
      <ChatResizeBarBottom />
      <ChatResizeCorner />
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">AI</span>
          {headerLabel}
        </div>
        <div className="chat-header-meta-row">
          <div className="card-meta">{headerMeta}</div>
          <ChatWidthControls />
        </div>
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        {messages.map((m) => (
          <ChatMessageView
            key={m.id}
            message={m}
            summarizeAction={summarizeAction}
            noActionKind={noActionKind}
            dangerousKinds={dangerousKinds}
            onApply={(a) => applyMessage(m.id, a)}
            onDismiss={() => dismissMessage(m.id)}
          />
        ))}
      </div>

      <div className="chat-suggestions">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            className="chat-suggest"
            disabled={streaming}
            onClick={() => send(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="chat-mode-hint">
        <span>💬 자연어는 답변</span>
        <span className="chat-mode-hint-sep">·</span>
        <span><code>#</code>으로 시작하면 액션</span>
      </div>

      <form
        className={`chat-stub${input.trimStart().startsWith("#") ? " is-action-mode" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        {input.trimStart().startsWith("#") && (
          <span className="chat-action-mode-label" aria-hidden>⚡ ACTION</span>
        )}
        <textarea
          className="chat-input chat-input-active chat-input-multiline"
          placeholder={placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
          autoComplete="off"
          rows={1}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button
          type="submit"
          className="chat-send chat-send-active"
          disabled={streaming || !input.trim()}
        >
          {streaming ? "…" : "전송"}
        </button>
        {streaming && (
          <button
            type="button"
            className="chat-send chat-stop"
            onClick={() => abortRef.current?.abort()}
          >
            중지
          </button>
        )}
      </form>
    </div>
  );
}

/**
 * 채팅 헤더 size 컨트롤 — 현재 너비/높이 표시 + reset 버튼.
 * 실제 드래그는 ChatResizeBar (좌측) / ChatResizeBarBottom (하단) / ChatResizeCorner (좌하단).
 */
export function ChatWidthControls() {
  const { width, height, hydrated, resetAll } = useChatSize();
  return (
    <div className="chat-width-controls" aria-label="채팅 패널 크기">
      <button
        type="button"
        className="chat-width-reset"
        onClick={resetAll}
        disabled={!hydrated}
        title="기본 크기로 복원 (가로 360px · 세로 50vh)"
      >
        ↺
      </button>
    </div>
  );
}

/** 좌측 가장자리 — 가로 drag bar (ew-resize). */
export function ChatResizeBar() {
  const { width, hydrated, startDragX } = useChatSize();
  return (
    <div
      className="chat-resize-bar chat-resize-bar-left"
      role="separator"
      aria-orientation="vertical"
      aria-label="채팅 패널 너비 조절 (드래그)"
      aria-valuenow={width}
      aria-valuemin={280}
      aria-valuemax={900}
      onPointerDown={hydrated ? startDragX : undefined}
      title="가로 너비 조절"
    >
      <span className="chat-resize-grip chat-resize-grip-vert" aria-hidden />
    </div>
  );
}

/** 하단 가장자리 — 세로 drag bar (ns-resize). */
export function ChatResizeBarBottom() {
  const { height, hydrated, startDragY } = useChatSize();
  return (
    <div
      className="chat-resize-bar chat-resize-bar-bottom"
      role="separator"
      aria-orientation="horizontal"
      aria-label="채팅 패널 높이 조절 (드래그)"
      aria-valuenow={height}
      aria-valuemin={240}
      aria-valuemax={1600}
      onPointerDown={hydrated ? startDragY : undefined}
      title="세로 높이 조절"
    >
      <span className="chat-resize-grip chat-resize-grip-horiz" aria-hidden />
    </div>
  );
}

/** 좌하단 모서리 — 가로+세로 동시 (nesw-resize). */
export function ChatResizeCorner() {
  const { hydrated, startDragXY } = useChatSize();
  return (
    <div
      className="chat-resize-corner"
      role="separator"
      aria-label="채팅 패널 가로·세로 동시 조절 (드래그)"
      onPointerDown={hydrated ? startDragXY : undefined}
      title="가로·세로 동시 조절"
    >
      <span className="chat-resize-corner-grip" aria-hidden>◢</span>
    </div>
  );
}

function ChatMessageView<TAction extends { kind: string }>({
  message,
  summarizeAction,
  noActionKind,
  dangerousKinds,
  onApply,
  onDismiss,
}: {
  message: Message<TAction>;
  summarizeAction: (a: TAction) => string;
  noActionKind: string;
  dangerousKinds: readonly string[];
  onApply: (a: TAction) => void;
  onDismiss: () => void;
}) {
  const showAction =
    message.action &&
    message.action.ok &&
    message.action.action.kind !== noActionKind &&
    message.applied === "pending";
  // 본문 비고(LLM이 [본문 의무] 어김) + 위험 kind면 자가 발동 가능성. [실행] 차단(#15).
  const isDangerousNoBody =
    showAction &&
    !message.display &&
    !message.pending &&
    message.action!.ok &&
    dangerousKinds.includes(message.action!.action.kind);
  const errorReason =
    message.action &&
    !message.action.ok &&
    message.action.error !== "no_marker" &&
    // marker_mismatch는 LLM이 END 마커 빠뜨린 케이스가 대부분 — 본문 답변은 정상이므로 hide.
    message.action.error !== "marker_mismatch" &&
    // redundant_action은 동일 컨텍스트 추천 — 본문은 정상.
    message.action.error !== "redundant_action"
      ? message.action.error
      : null;

  // 본문 비고 액션만 emit한 경우 — explanation을 fallback 본문으로 표시.
  // LLM이 [본문 의무] 룰을 따르지 않아도 사용자가 맥락을 받도록 안전망.
  const fallbackExplanation =
    !message.display &&
    !message.pending &&
    message.action &&
    message.action.ok &&
    message.action.action.kind !== noActionKind
      ? (message.action.action as { explanation?: unknown }).explanation
      : null;
  const hasFallback = typeof fallbackExplanation === "string" && fallbackExplanation.length > 0;

  return (
    <div className={`chat-msg chat-msg-${message.role}`}>
      <div className="chat-msg-body">
        {message.display ? (
          // 마크다운 렌더링 (#20). react-markdown은 default로 HTML 비활성 → injection 안전.
          // 사용자 메시지는 plain text 유지(굵게 등 자체 표현 X) — assistant/system만 마크다운.
          message.role === "user" ? (
            message.display
          ) : (
            <ReactMarkdown>{message.display}</ReactMarkdown>
          )
        ) : message.pending ? (
          <span className="chat-typing">…</span>
        ) : hasFallback ? (
          <>
            <span className="muted">(본문 없이 액션만 제안 — 아래 카드 확인)</span>
            <br />
            <ReactMarkdown>{fallbackExplanation as string}</ReactMarkdown>
          </>
        ) : (
          <span className="muted">(빈 응답)</span>
        )}
      </div>

      {message.fallback && (
        <div className="chat-flag chat-flag-warn">⚠ 폴백: LLM 응답 실패</div>
      )}
      {!!message.forbidden && message.forbidden > 0 && (
        <div className="chat-flag chat-flag-warn">
          ⚠ 표현 검증: 금지 패턴 {message.forbidden}건 감지
        </div>
      )}
      {errorReason && (
        <div className="chat-flag chat-flag-warn">
          ⚠ 액션 검증 실패: {errorReason}
        </div>
      )}

      {showAction && message.action && message.action.ok && (
        <div className="chat-action-card">
          <div className="chat-action-title">
            제안: {summarizeAction(message.action.action)}
          </div>
          {isDangerousNoBody && (
            <div className="chat-flag chat-flag-warn">
              ⚠ 본문 없이 자가 발동 가능성 — AI에 더 구체적으로 요청해 주세요. (실행 비활성)
            </div>
          )}
          <div className="chat-action-actions">
            <button
              type="button"
              className="chat-action-btn chat-action-apply"
              disabled={isDangerousNoBody}
              onClick={() =>
                onApply((message.action as { ok: true; action: TAction }).action)
              }
            >
              실행
            </button>
            <button
              type="button"
              className="chat-action-btn chat-action-cancel"
              onClick={onDismiss}
            >
              취소
            </button>
          </div>
        </div>
      )}

      {message.applied === "applied" && (
        <div className="chat-flag chat-flag-ok">✓ 적용됨</div>
      )}
      {message.applied === "dismissed" && (
        <div className="chat-flag muted">취소됨</div>
      )}
    </div>
  );
}
