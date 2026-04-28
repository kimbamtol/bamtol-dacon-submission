/**
 * Chat session — multi-turn LLM 대화 + dashboard 변경 제안 유도.
 *
 * 정책 (사용자 결정 Q3=a, 2026-04-27):
 *   - 대화는 채팅창에서 누적 (메모리 only — 탭 닫으면 초기화 / Q2=a)
 *   - AI는 즉시 대시보드 변경 X. 의도가 분류되면 "이렇게 변경하려고 합니다 [요약]" 제안
 *   - 사용자가 [네 / 아니오 / 그 외 자유 입력]으로 응답 → "네"일 때만 메인 영역 갱신
 *   - 같은 검색바 흐름과 통합 — confirmation 후 /api/answer/stream 호출과 동일 결과
 *
 * 본 모듈은 비-스트리밍 단순 컴플리션. 채팅 톤이라 토큰 단위 스트리밍 불필요.
 *
 * 입력 → 출력:
 *   POST { messages: ChatMessage[], current_question?: string }
 *   200 { reply: string, proposal?: { intent, summary, question } }
 *
 * proposal이 있으면 클라이언트가 confirmation UI를 띄움. proposal.question이
 * "예" 응답 시 /api/answer/stream에 전달할 자연어 질문.
 */

export type ChatRole = "system" | "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export type ChatProposal = {
  /** 사용자가 "네"라고 답하면 /api/answer/stream에 전달할 자연어 질문 */
  question: string;
  /** 채팅창에 보여줄 한 줄 요약 */
  summary: string;
};

export type ChatReply = {
  reply: string;
  proposal: ChatProposal | null;
};
