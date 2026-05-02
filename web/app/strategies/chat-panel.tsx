"use client";

/**
 * /strategies AI 코파일럿 패널 (ADR-007 Phase A).
 *
 * 종목 페이지의 chat-panel.tsx 패턴 재사용 (멀티턴 SSE + ACTION envelope + nonce
 * defense-in-depth + abort 마감). 액션은 strategy-schema.ts:
 *   select_preset / select_ticker / goto_stock / no_action.
 */

import { stripChatBody as stripActionMarker } from "@/lib/actions/_marker";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import {
  parseStrategyAction,
  summarizeStrategyAction,
  type StrategyAction,
  type StrategyParseResult,
} from "@/lib/actions/strategy-schema";
import {
  ChatResizeBar,
  ChatResizeBarBottom,
  ChatResizeCorner,
  ChatWidthControls,
} from "@/app/components/chat/generic-chat-panel";
import {
  addCustomStrategy,
  removeCustomStrategy,
  useCustomStrategies,
} from "@/lib/strategy-tuning/store";
import { customKey } from "@/lib/strategy-tuning/lookup";
import { MAX_CUSTOM_STRATEGIES } from "@/lib/strategy-tuning/spec";

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  display?: string;
  pending?: boolean;
  action?: StrategyParseResult;
  applied?: "pending" | "applied" | "dismissed";
  forbidden?: number;
  fallback?: boolean;
  duration_ms?: number;
};

type SseDone = {
  body: string;
  action: StrategyParseResult;
  forbidden: string[];
  fallback: boolean;
  duration_ms: number;
};

type Props = {
  presetKey: string;
  presetName: string;
  code?: string;
  codeName?: string;
  presetKeys: readonly string[];
  codes: readonly string[];
};


function genId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// 정보성 칩 + #으로 시작하는 액션 칩 혼합 (#19 # sentinel).
const SUGGESTIONS = [
  "이 전략 약점은?",
  "다른 전략과 비교",
  "#삼성전자로 바꿔",
  "#RSI 전략으로 변경",
];

export function StrategyChatPanel({
  presetKey,
  presetName,
  code,
  codeName,
  presetKeys,
  codes,
}: Props) {
  const router = useRouter();
  const customs = useCustomStrategies();
  const customMeta = useMemo(
    () =>
      customs.map((c) => ({
        id: c.id,
        name: c.name,
        key: customKey(c.def),
      })),
    [customs],
  );
  const slotsRemaining = MAX_CUSTOM_STRATEGIES - customs.length;
  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: "intro",
      role: "assistant",
      text: "",
      display: `안녕하세요. **전략 학습 모드**입니다. 현재 ${presetName} 전략 + ${
        codeName ? `${codeName} 종목` : "종목 미선택"
      }을 보고 있어요. 작동 원리·강약점·다른 전략과 비교, 종목 페이지 진입 권유 등 무엇이든 물어보세요.`,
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

  // 컨텍스트(전략/종목) 변경 시 채팅 리셋 (안전).
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setMessages([
      {
        id: "intro-" + presetKey + (code ?? ""),
        role: "assistant",
        text: "",
        display: `${presetName} 전략 + ${
          codeName ? `${codeName} (${code})` : "종목 미선택"
        } 컨텍스트로 전환했습니다.`,
      },
    ]);
    setInput("");
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [presetKey, code, presetName, codeName]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    const userMsg: Message = { id: genId(), role: "user", text: trimmed, display: trimmed };
    const pendingId = genId();
    const pending: Message = {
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
      const res = await fetch("/api/strategies/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          history,
          presetKey,
          code,
          customStrategies: customMeta,
          customSlotsRemaining: slotsRemaining,
        }),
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
              // eslint-disable-next-line react-hooks/immutability
              acc += data.text;
              const display = stripActionMarker(acc);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === pendingId ? { ...m, text: acc, display } : m,
                ),
              );
            }
          } else if (ev.event === "done") {
            const data = ev.data as SseDone;
            // 클라이언트 재검증 (defense-in-depth)
            let action: StrategyParseResult = data.action;
            if (typeof nonce === "string") {
              const reparsed = parseStrategyAction(data.body, nonce, {
                presetKeys,
                codes,
                currentPresetKey: presetKey,
                currentCode: code,
                customStrategies: customMeta,
                customSlotsRemaining: slotsRemaining,
              });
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
                        action.ok && action.action.kind !== "no_action"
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

  function applyMessage(msgId: string, action: StrategyAction) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: "applied" } : m)),
    );
    switch (action.kind) {
      case "select_preset":
        router.push(`/strategies?preset=${action.presetKey}`);
        break;
      case "select_ticker":
        router.push(
          `/strategies?preset=${action.presetKey ?? presetKey}&code=${action.code}`,
        );
        break;
      case "goto_stock":
        router.push(`/stock/${action.code}`);
        break;
      case "create_custom_strategy":
        addCustomStrategy(action.def, action.name);
        break;
      case "delete_custom_strategy":
        removeCustomStrategy(action.customId);
        break;
      case "select_custom_strategy":
        // 현재 페이지에는 routing이 없으므로 단순 highlight (no-op).
        break;
      case "no_action":
        break;
    }
  }
  function dismissMessage(msgId: string) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: "dismissed" } : m)),
    );
  }

  const placeholder = useMemo(
    () =>
      streaming
        ? "응답 받는 중…"
        : "질문은 자연어 / 액션은 # 으로 시작 (예: #삼성전자로 바꿔)",
    [streaming],
  );

  return (
    <div className="card stock-chat-card chat-panel strategy-chat">
      <ChatResizeBar />
      <ChatResizeBarBottom />
      <ChatResizeCorner />
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">AI</span>튜터
        </div>
        <div className="chat-header-meta-row">
          <div className="card-meta"></div>
          <ChatWidthControls />
        </div>
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        {messages.map((m) => (
          <ChatMessageView
            key={m.id}
            message={m}
            onApply={(a) => applyMessage(m.id, a)}
            onDismiss={() => dismissMessage(m.id)}
          />
        ))}
      </div>

      <div className="chat-suggestions">
        {SUGGESTIONS.map((s) => (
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

function ChatMessageView({
  message,
  onApply,
  onDismiss,
}: {
  message: Message;
  onApply: (a: StrategyAction) => void;
  onDismiss: () => void;
}) {
  const showAction =
    message.action &&
    message.action.ok &&
    message.action.action.kind !== "no_action" &&
    message.applied === "pending";
  const errorReason =
    message.action &&
    !message.action.ok &&
    message.action.error !== "no_marker" &&
    message.action.error !== "marker_mismatch" &&
    // redundant_action은 LLM이 동일 컨텍스트 추천 — 본문은 정상이므로 사용자에게는 hide.
    message.action.error !== "redundant_action"
      ? humanizeError(message.action.error)
      : null;

  return (
    <div className={`chat-msg chat-msg-${message.role}`}>
      <div className="chat-msg-body">
        {message.display ? (
          // 마크다운 렌더링 (#20). user 메시지는 plain text.
          message.role === "user" ? (
            message.display
          ) : (
            <ReactMarkdown>{message.display}</ReactMarkdown>
          )
        ) : message.pending ? (
          <span className="chat-typing">…</span>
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
            제안: {summarizeStrategyAction(message.action.action)}
          </div>
          <div className="chat-action-explain muted">
            {message.action.action.explanation}
          </div>
          <div className="chat-action-actions">
            <button
              type="button"
              className="chat-action-btn chat-action-apply"
              onClick={() =>
                onApply(
                  (message.action as { ok: true; action: StrategyAction }).action,
                )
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

function humanizeError(err: string): string {
  switch (err) {
    case "max_custom_reached":
      return "내 전략 슬롯이 가득 찼습니다 (최대 3개).";
    case "duplicate_custom":
      return "이미 동일한 조합의 전략이 있습니다.";
    case "unknown_base":
      return "지원하지 않는 base 전략입니다 (RSI / Stochastic / GoldenCross 만 가능).";
    case "unknown_custom":
      return "존재하지 않는 내 전략 ID입니다.";
    case "unknown_preset":
      return "존재하지 않는 사전 정의 전략입니다.";
    case "unknown_code":
      return "선정 50종목에 없는 코드입니다.";
    case "invalid_field":
      return "잘못된 입력값.";
    case "missing_field":
      return "필수 필드 누락.";
    case "invalid_json":
      return "JSON 파싱 실패.";
    default:
      return err;
  }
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
