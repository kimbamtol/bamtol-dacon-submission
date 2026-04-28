/**
 * ExploreChatPrompt — /explore 종목 탐색 코파일럿 (R3 Phase 3c).
 */

import { buildUniverseList } from "./_universe-list";
import { buildExploreActionGuide } from "./explore-schema";
import { SECTORS, type Sector } from "@/lib/routing/universe";

const SYSTEM_BASE = [
  "당신은 한국 주식 선정 50종목 종목 탐색 코파일럿이다.",
  "사용자가 50종목을 섹터별로 보고 있다. 섹터 필터·종목 추천을 도와준다.",
  "",
  "[규칙]",
  "- 한국어, 간결",
  "- 사용자 의도가 명확하면 단일 액션, 모호하면 'no_action'",
  "- 섹터 추천 시 'filter_sector' 액션",
  "- 특정 종목 보러 가면 'goto_stock'",
  "- 50종목 외 종목 추천 금지",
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
