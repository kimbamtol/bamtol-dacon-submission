"use client";

/**
 * ChatPanel — 종목 컨텍스트 멀티턴 채팅 + 액션 confirmation flow (ADR-006 Phase 4).
 *
 * 흐름:
 *   1. 사용자 입력 → POST /api/stock/[code]/chat/stream (SSE)
 *   2. token 누적 → 'pending' assistant message에 라이브 렌더 (마커 안 본문은 표시 안 함)
 *   3. done 이벤트 도착 → action 검증 결과 첨부
 *      - chart_action → confirmation 카드(실행/취소) 노출, [실행] 시 onAction 콜백
 *      - 그 외(no_action / widget_append / analysis_request / parse error) → 안내만
 *
 * 기존 인프라 재사용: lib/llm/forbiddenPatterns(server-side 1차 검사 + 클라 표시).
 */

import { stripChatBody as stripActionMarker } from "@/lib/actions/_marker";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import {
  ChatResizeBar,
  ChatResizeBarBottom,
  ChatResizeCorner,
  ChatWidthControls,
} from "@/app/components/chat/generic-chat-panel";
import {
  parseAction,
  summarizeAction,
  type ChatAction,
  type ParseResult,
  type Timeframe,
} from "@/lib/actions/schema";
import type { IndicatorId } from "@/lib/indicators/registry";
// sector는 KR universe 의 Sector 외에 DB-backed US/Crypto sector 문자열도 받음.
import { normalizePaste, type Material } from "@/lib/material/readability";

type Role = "user" | "assistant";

type Message = {
  id: string;
  role: Role;
  text: string;
  pending?: boolean;
  /** 마커 제거된 표시용 본문. */
  display?: string;
  /** 도착 시점에 결정. */
  action?: ParseResult;
  forbidden?: number;
  fallback?: boolean;
  duration_ms?: number;
  /** 사용자가 confirm 버튼 누른 후 처리 상태 */
  applied?: "pending" | "applied" | "dismissed";
};

type SseDone = {
  body: string;
  action: ParseResult;
  forbidden: { rule: string; match: string }[];
  fallback: boolean;
  duration_ms: number;
};

type Props = {
  stockCode: string;
  stockName: string;
  sector: string;
  timeframe: Timeframe;
  activeIndicators: IndicatorId[];
  onAction: (action: ChatAction) => void;
};

// 알럿 카드 → 종목 페이지 진입 시 자동 채울 prompt draft.
const ALERT_DRAFTS: Record<string, string> = {
  rsi_oversold: "이 종목 RSI가 과매도 구간인데, 작동 원리와 진입 시 주의점 설명해줘.",
  volume_spike: "오늘 거래량이 직전 20일 평균보다 크게 늘었어. 어떤 신호일 수 있고 어떻게 해석해야 해?",
  drawdown_low: "이 종목이 최근 30일 신저점을 갱신했어. 추가 하락 위험 vs 반등 신호 관점에서 분석해줘.",
  market_alpha:
    "이 종목이 최근 1년간 시장 지수 대비 큰 괴리를 보였어. 왜 이렇게 시장과 다르게 움직였는지 가설을 짚어줘.",
};

function genId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// 정보성 칩 + #으로 시작하는 액션 칩 혼합 (#19 # sentinel).
const SUGGESTIONS = [
  "이 종목 어때?",
  "섹터 평균 보여줘",
  "#차트에 RSI 추가",
  "#5분봉으로",
  "#보조지표 전체 해제",
];

export function ChatPanel({
  stockCode,
  stockName,
  sector,
  timeframe,
  activeIndicators,
  onAction,
}: Props) {
  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: "intro",
      role: "assistant",
      text: "",
      display: `안녕하세요. ${stockName}(${stockCode}, ${sector}) 컨텍스트로 답합니다. "RSI 추가해줘", "5분봉으로 보여줘" 같이 요청하면 차트가 즉시 변경됩니다(확인 1회 거침). \`#\` 으로 시작하면 액션(예: \`#섹터 비교 카드\`).\n\n*과거 데이터 기반 분석이며 투자 권유가 아닙니다.*`,
    },
  ]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [material, setMaterial] = useState<Material | null>(null);
  const [showAttach, setShowAttach] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // /market 알럿 카드 클릭 시 ?alert=<type>으로 진입 — prompt draft 자동 채움.
  const sp = useSearchParams();
  const alertDraftApplied = useRef(false);
  useEffect(() => {
    if (alertDraftApplied.current) return;
    const t = sp.get("alert");
    if (!t) return;
    const draft = ALERT_DRAFTS[t];
    if (!draft) return;
    alertDraftApplied.current = true;
    setInput(draft);
  }, [sp]);

  // 새 메시지 시 자동 스크롤
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // 종목 변경 시 채팅 초기화 (안전)
  useEffect(() => {
    setMessages([
      {
        id: "intro-" + stockCode,
        role: "assistant",
        text: "",
        display: `${stockName}(${stockCode}) 컨텍스트로 전환했습니다. 무엇이든 물어보세요.`,
      },
    ]);
    setInput("");
    setMaterial(null);
    setShowAttach(false);
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, [stockCode, stockName]);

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
      // pending assistant 메시지는 history 제외 — partial ACTION 마커 누설 차단 (Codex 1R Item 3).
      .filter((m) => !(m.role === "assistant" && m.pending))
      .map((m) => ({
        role: m.role,
        // assistant 본문은 ACTION 마커 + LLM 노이즈가 strip된 display를 우선 사용.
        // raw text를 그대로 보내면 LLM이 마커를 모방해 다시 emit할 위험이 있음.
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
      const res = await fetch(`/api/stock/${stockCode}/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          history,
          timeframe,
          activeIndicators,
          material,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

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
            const data = ev.data as SseDone;
            // 서버가 검증한 액션을 클라이언트가 다시 검증한다 (defense-in-depth).
            // 서버가 보낸 nonce(meta)로 본문에서 직접 parseAction. 결과가 일치하지 않으면 거절.
            let action: ParseResult = data.action;
            if (typeof nonce === "string") {
              const reparsed = parseAction(data.body, nonce);
              if (!reparsed.ok || !data.action.ok) {
                action = reparsed;
              } else if (
                JSON.stringify(reparsed.action) !== JSON.stringify(data.action.action)
              ) {
                action = { ok: false, error: "marker_mismatch" };
              } else {
                action = reparsed;
              }
            } else {
              // nonce 미수신 → 액션 신뢰 불가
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
                        // #31: chart_action 외 widget_append, analysis_request도 confirmation
                        // pending. 이전엔 chart_action만 pending이라 widget_append 카드가 UI에
                        // 안 떴음.
                        action.ok &&
                        (action.action.kind === "chart_action" ||
                          action.action.kind === "widget_append" ||
                          action.action.kind === "analysis_request")
                          ? "pending"
                          : undefined,
                    }
                  : m,
              ),
            );
          } else if (ev.event === "error") {
            // token이 placeholder로 이미 흘러갔을 수 있음. 무시 — done에서 수습.
          }
        }
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        // 사용자가 중지 → pending 메시지를 마감(text 비움) — 다음 history에 partial 마커 미포함.
        setMessages((prev) =>
          prev.map((m) =>
            m.id === pendingId
              ? {
                  ...m,
                  pending: false,
                  display: m.display ? `${m.display.trim()} (중단됨)` : "(중단됨)",
                  text: "",
                  action: { ok: false, error: "no_marker" },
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

  function applyMessage(msgId: string, action: ChatAction) {
    onAction(action);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: "applied" } : m)),
    );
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
        : "질문은 자연어 / 액션은 # 으로 시작 (예: #차트에 RSI 추가)",
    [streaming],
  );

  return (
    <div className="card stock-chat-card chat-panel">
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

      <MaterialAttach
        material={material}
        onChange={setMaterial}
        open={showAttach}
        onToggleOpen={setShowAttach}
        disabled={streaming}
      />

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
            // Enter = 전송, Shift+Enter = 줄바꿈, IME 조합 중에는 무시.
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
  onApply: (a: ChatAction) => void;
  onDismiss: () => void;
}) {
  const showAction =
    message.action &&
    message.action.ok &&
    (message.action.action.kind === "chart_action" ||
      message.action.action.kind === "widget_append") &&
    message.applied === "pending";
  const actionExplain =
    message.action &&
    message.action.ok &&
    message.action.action.kind !== "chart_action" &&
    message.action.action.kind !== "widget_append"
      ? message.action.action
      : null;
  const errorReason =
    message.action &&
    !message.action.ok &&
    message.action.error !== "no_marker" &&
    message.action.error !== "marker_mismatch"
      ? message.action.error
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
            {message.action.action.kind === "chart_action"
              ? "차트 변경 제안"
              : "분석 카드 추가 제안"}
            : {summarizeAction(message.action.action)}
          </div>
          {(message.action.action.kind === "chart_action" ||
            message.action.action.kind === "widget_append") && (
            <div className="chat-action-explain muted">
              {message.action.action.explanation}
            </div>
          )}
          <div className="chat-action-actions">
            <button
              type="button"
              className="chat-action-btn chat-action-apply"
              onClick={() => onApply((message.action as { ok: true; action: ChatAction }).action)}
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

      {actionExplain && (
        <div className="chat-flag muted">
          {actionExplain.kind === "no_action"
            ? "변경 없음"
            : actionExplain.needsMaterial
              ? "자료 분석 요청 — 자료가 첨부되지 않았습니다. 채팅 입력 위 ‘자료 첨부’로 텍스트/URL을 추가해 주세요."
              : "자료 분석 요청 — 첨부된 자료를 종목과 결합해 다음 답변에 반영합니다."}
        </div>
      )}
    </div>
  );
}

function MaterialAttach({
  material,
  onChange,
  open,
  onToggleOpen,
  disabled,
}: {
  material: Material | null;
  onChange: (m: Material | null) => void;
  open: boolean;
  onToggleOpen: (next: boolean) => void;
  disabled: boolean;
}) {
  const [tab, setTab] = useState<"paste" | "url">("paste");
  const [pasteText, setPasteText] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function commitPaste() {
    if (!pasteText.trim()) return;
    onChange(normalizePaste(pasteText));
    setPasteText("");
    onToggleOpen(false);
  }

  async function commitUrl() {
    const url = urlInput.trim();
    if (!url) return;
    setError(null);
    setFetching(true);
    try {
      const res = await fetch("/api/material/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
        throw new Error(`${err.error ?? `HTTP ${res.status}`}${err.detail ? ` (${err.detail})` : ""}`);
      }
      const m = (await res.json()) as Material;
      onChange(m);
      setUrlInput("");
      onToggleOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  }

  if (material) {
    const previewText = material.text.replace(/\s+/g, " ").trim();
    return (
      <div className="material-pill">
        <span className="material-pill-icon" aria-hidden>
          📎
        </span>
        <div className="material-pill-body">
          <div className="material-pill-title">
            {material.source === "url" ? (
              <>
                <span className="material-pill-source">URL</span>
                {material.title ?? material.url}
              </>
            ) : (
              <>
                <span className="material-pill-source">PASTE</span>
                {previewText.slice(0, 80)}
                {previewText.length > 80 && "…"}
              </>
            )}
          </div>
          <div className="material-pill-meta muted">
            {material.originalLength.toLocaleString("ko-KR")}자
            {material.truncated && " · 발췌"}
            {material.url ? ` · ${shortHost(material.url)}` : ""}
            {" · "}
            <span title="제거하기 전까지 모든 후속 질문에 자동 첨부">상시 첨부</span>
          </div>
        </div>
        <button
          type="button"
          className="material-pill-remove"
          onClick={() => onChange(null)}
          aria-label="첨부 제거"
          disabled={disabled}
        >
          ×
        </button>
      </div>
    );
  }

  return (
    <div className={`material-attach ${open ? "is-open" : ""}`}>
      {!open && (
        <button
          type="button"
          className="material-attach-cta"
          onClick={() => onToggleOpen(true)}
          disabled={disabled}
        >
          📎 자료 첨부 (텍스트 / URL)
        </button>
      )}
      {open && (
        <div className="material-attach-panel">
          <div className="material-attach-tabs">
            <button
              type="button"
              className={`mat-tab ${tab === "paste" ? "is-active" : ""}`}
              onClick={() => setTab("paste")}
            >
              텍스트 붙여넣기
            </button>
            <button
              type="button"
              className={`mat-tab ${tab === "url" ? "is-active" : ""}`}
              onClick={() => setTab("url")}
            >
              URL 가져오기
            </button>
            <button
              type="button"
              className="material-attach-close"
              onClick={() => onToggleOpen(false)}
              aria-label="닫기"
            >
              ×
            </button>
          </div>
          {tab === "paste" ? (
            <>
              <textarea
                className="mat-textarea"
                rows={4}
                placeholder="기사 본문 등을 붙여넣으세요. 자료에 명시된 사실만 인용 — 면책 트리거 T-Material 자동 부착."
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                disabled={disabled}
              />
              <div className="mat-actions">
                <span className="muted">{pasteText.length.toLocaleString("ko-KR")}자</span>
                <button
                  type="button"
                  className="chat-action-btn chat-action-apply"
                  onClick={commitPaste}
                  disabled={!pasteText.trim() || disabled}
                >
                  첨부
                </button>
              </div>
            </>
          ) : (
            <>
              <input
                type="url"
                className="mat-url"
                placeholder="https://example.com/article (https 만 지원)"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                disabled={disabled || fetching}
              />
              <div className="mat-actions">
                {error && <span className="chat-flag chat-flag-warn">{error}</span>}
                <button
                  type="button"
                  className="chat-action-btn chat-action-apply"
                  onClick={commitUrl}
                  disabled={!urlInput.trim() || disabled || fetching}
                >
                  {fetching ? "가져오는 중…" : "가져오기"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function shortHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

type SseEvent = { event: string; data: unknown };

function parseSse(block: string): SseEvent | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }
  if (dataLines.length === 0) return null;
  const raw = dataLines.join("\n");
  try {
    return { event, data: JSON.parse(raw) };
  } catch {
    return null;
  }
}
