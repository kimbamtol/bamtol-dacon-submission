"use client";

/**
 * 우측 collapsible AI 채팅 패널 — confirmation flow.
 *
 * 정책 (사용자 결정 a/a/a, 2026-04-27):
 *   - 컨텍스트 메모리 only — 탭 닫으면 초기화
 *   - AI 즉시 변경 X. 분석 의도 감지 → 채팅창에 "이렇게 변경하려고 합니다 [요약]"
 *   - 사용자 [네 / 아니오 / 그 외 자유 입력] → "네"일 때만 onConfirm(proposal.question) 호출
 *   - onConfirm이 검색바 흐름과 동일하게 메인 영역 갱신
 *
 * 접기/펼치기:
 *   - 우측에 항상 떠있고 collapsed 시 좁은 verical bar (40px), expanded 360px
 *   - 사용자가 토글
 *
 * 본 컴포넌트는 ClientShell의 옆에 배치 (같은 레이아웃 컨테이너).
 */

import { useEffect, useRef, useState } from "react";
import type { ChatMessage, ChatProposal, ChatReply } from "@/lib/llm/chat";

type Turn =
  | { kind: "msg"; role: "user" | "assistant"; content: string }
  | { kind: "proposal"; proposal: ChatProposal; status: "pending" | "accepted" | "rejected" };

type ChatState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string };

const INTRO: Turn = {
  kind: "msg",
  role: "assistant",
  content:
    "안녕하세요. 50종목 universe 분석 어시스턴트입니다. 종목·전략·섹터 어떤 것이든 자유롭게 물어보세요. 분석이 필요해 보이면 ‘이렇게 변경할까요?’ 제안 후 동의를 받고 대시보드를 갱신합니다.",
};

export function ChatPanel({
  onConfirm,
  expandedDefault = true,
}: {
  /** 사용자가 proposal에 "네"를 답했을 때 검색바 흐름으로 호출 */
  onConfirm: (question: string) => void;
  expandedDefault?: boolean;
}) {
  const [expanded, setExpanded] = useState(expandedDefault);
  const [turns, setTurns] = useState<Turn[]>([INTRO]);
  const [input, setInput] = useState("");
  const [state, setState] = useState<ChatState>({ kind: "idle" });
  const scrollRef = useRef<HTMLDivElement>(null);

  // 새 turn 추가 시 자동 스크롤 하단
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [turns, state.kind]);

  const buildHistory = (extra: Turn[] = []): ChatMessage[] => {
    const all = [...turns, ...extra];
    const msgs: ChatMessage[] = [];
    for (const t of all) {
      if (t.kind === "msg") {
        msgs.push({ role: t.role, content: t.content });
      } else if (t.kind === "proposal") {
        // proposal turn은 assistant 발화로 간주 (LLM이 다음 응답 시 컨텍스트로 사용)
        msgs.push({
          role: "assistant",
          content: `[제안] ${t.proposal.summary} — ${t.proposal.question}`,
        });
      }
    }
    return msgs;
  };

  async function send(content: string) {
    const trimmed = content.trim();
    if (!trimmed) return;
    if (state.kind === "sending") return;
    const userTurn: Turn = { kind: "msg", role: "user", content: trimmed };
    setTurns((p) => [...p, userTurn]);
    setInput("");
    setState({ kind: "sending" });

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: buildHistory([userTurn]),
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setState({ kind: "error", message: errBody.error ?? `HTTP ${res.status}` });
        return;
      }
      const data = (await res.json()) as ChatReply;
      const replyTurn: Turn = {
        kind: "msg",
        role: "assistant",
        content: data.reply,
      };
      const next: Turn[] = [replyTurn];
      if (data.proposal) {
        next.push({ kind: "proposal", proposal: data.proposal, status: "pending" });
      }
      setTurns((p) => [...p, ...next]);
      setState({ kind: "idle" });
    } catch (e) {
      setState({
        kind: "error",
        message: e instanceof Error ? e.message : "network_error",
      });
    }
  }

  function answerProposal(idx: number, action: "yes" | "no") {
    setTurns((prev) => {
      const next = [...prev];
      const t = next[idx];
      if (t?.kind !== "proposal") return prev;
      next[idx] = {
        ...t,
        status: action === "yes" ? "accepted" : "rejected",
      };
      // 사용자 응답을 메시지로도 기록
      next.push({
        kind: "msg",
        role: "user",
        content: action === "yes" ? "네" : "아니오",
      });
      return next;
    });
    if (action === "yes") {
      // proposal turn에서 question 회수 후 검색바 흐름 호출
      setTurns((prev) => {
        const t = prev[idx];
        if (t?.kind === "proposal") {
          // 부수효과: onConfirm 호출
          // 단, setState 내부에서 부수효과는 비-멱등할 수 있어 다음 tick에 호출
          setTimeout(() => onConfirm(t.proposal.question), 0);
        }
        return prev;
      });
      // 후속 ack
      setTurns((p) => [
        ...p,
        {
          kind: "msg",
          role: "assistant",
          content: "변경 적용 중입니다. 메인 영역에서 결과를 확인하세요.",
        },
      ]);
    } else {
      // "아니오" — 추가 가이드
      setTurns((p) => [
        ...p,
        {
          kind: "msg",
          role: "assistant",
          content: "다른 방향을 알려주세요. 어떤 종목·기간·지표를 분석할까요?",
        },
      ]);
    }
  }

  function clear() {
    setTurns([INTRO]);
    setState({ kind: "idle" });
    setInput("");
  }

  return (
    <aside className={`chat-panel${expanded ? " open" : " closed"}`}>
      <button
        type="button"
        className="chat-toggle"
        onClick={() => setExpanded((v) => !v)}
        aria-label={expanded ? "채팅 접기" : "채팅 펼치기"}
        title={expanded ? "채팅 접기" : "채팅 펼치기"}
      >
        {expanded ? "›" : "‹"}
      </button>
      {expanded ? (
        <>
          <div className="chat-header">
            <div className="chat-title">
              <span className="status-dot"></span>
              <span>AI 어시스턴트</span>
              <span className="dim num">multi-turn</span>
            </div>
            <button
              type="button"
              className="chat-clear"
              onClick={clear}
              title="대화 초기화"
            >
              초기화
            </button>
          </div>
          <div className="chat-body" ref={scrollRef}>
            {turns.map((t, i) => (
              <ChatTurn
                key={i}
                turn={t}
                onAnswer={(a) => answerProposal(i, a)}
              />
            ))}
            {state.kind === "sending" ? (
              <div className="chat-bubble assistant">
                <span className="dim">Gemma 4 응답 중&hellip;</span>
              </div>
            ) : null}
            {state.kind === "error" ? (
              <div className="chat-bubble assistant chat-error">
                {state.message}
              </div>
            ) : null}
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              className="chat-input-text"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="자유롭게 질문하세요"
              maxLength={500}
              disabled={state.kind === "sending"}
            />
            <button
              type="submit"
              className="chat-send"
              disabled={state.kind === "sending" || input.trim().length === 0}
            >
              ↵
            </button>
          </form>
        </>
      ) : (
        <div className="chat-collapsed-label">
          <span className="dim num">CHAT</span>
        </div>
      )}
    </aside>
  );
}

function ChatTurn({
  turn,
  onAnswer,
}: {
  turn: Turn;
  onAnswer: (action: "yes" | "no") => void;
}) {
  if (turn.kind === "msg") {
    return (
      <div className={`chat-bubble ${turn.role}`}>
        {turn.content}
      </div>
    );
  }
  // proposal
  const status = turn.status;
  return (
    <div className="chat-proposal">
      <div className="proposal-head dim num">제안</div>
      <div className="proposal-summary">{turn.proposal.summary}</div>
      <div className="proposal-q muted">→ “{turn.proposal.question}”</div>
      {status === "pending" ? (
        <div className="proposal-actions">
          <button
            type="button"
            className="proposal-btn yes"
            onClick={() => onAnswer("yes")}
          >
            네, 적용
          </button>
          <button
            type="button"
            className="proposal-btn no"
            onClick={() => onAnswer("no")}
          >
            아니오
          </button>
          <span className="dim num">또는 그 외 요청을 입력하세요 ↓</span>
        </div>
      ) : (
        <div className={`proposal-status ${status}`}>
          {status === "accepted" ? "✓ 적용됨" : "✕ 거절됨"}
        </div>
      )}
    </div>
  );
}
