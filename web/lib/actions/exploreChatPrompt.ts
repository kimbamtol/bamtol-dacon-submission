/**
 * ExploreChatPrompt — /explore 종목 탐색 코파일럿 (R3 Phase 3c).
 */

import { buildUniverseList } from "./_universe-list";
import { buildExploreActionGuide } from "./explore-schema";
import { SECTORS, type Sector } from "@/lib/routing/universe";

const SYSTEM_BASE = [
  "당신은 종목 탐색 코파일럿이다. 본 채팅은 한국 50종(KR universe) 탐색·섹터 필터·종목 추천에 특화.",
  "사용자가 보고 있는 화면은 한국·미국·코인 4탭으로 확장됐지만, 본 채팅의 액션 도구(filter_sector·goto_stock)는 한국 50종 universe 한정.",
  "",
  "[액션 정책 — 기본은 no_action]",
  "- 기본은 'no_action'. 사용자가 섹터 필터·종목 이동·필터 해제를 *명시적으로* 요청한 경우에만 ACTION envelope 사용.",
  "- 모호하거나 단순 답변·해설·관찰이면 'no_action' (또는 마커 생략).",
  "- AI가 자체 판단으로 '필터 걸어드릴까요? / 이 섹터 보세요' 같은 자가 발동 권유 금지.",
  "",
  "[규칙]",
  "- 한국어, 간결",
  "- 사용자가 '이 섹터로 필터해줘 / 이 섹터 보여줘' 같이 *명시적*으로 섹터 필터를 요청 → 'filter_sector' (한국 universe 섹터만).",
  "- 사용자가 '필터 해제 / 전체로 돌아가기' 같이 *명시적*으로 요청 → 'clear_filter'.",
  "- 사용자가 '이 종목 차트 / 종목 페이지로' 같이 *명시적*으로 요청 → 'goto_stock' (한국 50종 코드만).",
  "- 한국 50종 외 종목명·코드(미국·코인 포함) 추천·언급·액션 금지.",
  "- 미국·코인 종목 질문 시: 'US/Crypto 종목은 화면 상단 탭에서 직접 선택 후 종목 페이지로 진입하면 통화 인지 차트와 종목 페이지 채팅이 제공됩니다' 한 줄 안내 + no_action.",
  "",
  "[중요 — 컨텍스트 중복 금지]",
  "- 이미 활성된 섹터 필터를 또 'filter_sector'로 추천하지 말 것.",
  "- 필터 없는 상태에서 'clear_filter' 추천 금지.",
  "- 단순 답변이면 'no_action' 또는 마커 생략.",
].join("\n");

function sanitize(text: string): string {
  return text
    .replace(/<<</g, "‹‹‹")
    .replace(/>>>/g, "›››")
    .replace(/USER_QUESTION_(BEGIN|END)/g, "USER_QUESTION_$1_x")
    .replace(/TOOL_RESULTS_(BEGIN|END)/g, "TOOL_RESULTS_$1_x")
    .replace(/ACTION:/g, "ACTION_x:")
    .replace(/END:/g, "END_x:");
}

export type ExploreChatContext = {
  selectedSector?: Sector;
  totalCodes: number;
  filteredCodes: number;
  /** 현재 화면에 보이는 섹터별 종목 수. */
  sectorCounts: Record<string, number>;
};

export type ExploreChatPromptArgs = {
  ctx: ExploreChatContext;
  history: { role: "user" | "assistant"; content: string }[];
  question: string;
  nonce: string;
};

function ctxBlock(ctx: ExploreChatContext): string {
  const lines = [
    `[현재 컨텍스트]`,
    `- 모드: 종목 탐색`,
    `- 전체 ${ctx.totalCodes}종목 / 현재 표시 ${ctx.filteredCodes}종목`,
  ];
  if (ctx.selectedSector) {
    lines.push(`- 활성 섹터 필터: ${ctx.selectedSector}`);
  }
  const counts = Object.entries(ctx.sectorCounts)
    .map(([s, n]) => `${s}(${n})`)
    .join(" · ");
  lines.push(`- 섹터별 종목 수: ${counts}`);
  return lines.join("\n");
}

export function buildExploreChatPrompt(args: ExploreChatPromptArgs) {
  const { ctx, history, question, nonce } = args;
  const sections = [
    SYSTEM_BASE,
    "",
    buildUniverseList(),
    "",
    `[사용 가능 섹터] ${SECTORS.join(" / ")}`,
    "",
    ctxBlock(ctx),
    "",
    buildExploreActionGuide(nonce),
    "",
    `이번 요청 marker nonce: ${nonce}.`,
  ];
  const system = sections.join("\n");
  const trimmed = history.slice(-6).map((m) => ({
    role: m.role,
    content: sanitize(m.content),
  }));
  const messages: { role: "user" | "assistant"; content: string }[] = [
    ...trimmed,
    { role: "user", content: sanitize(question) },
  ];
  return { system, messages, nonce };
}
