/**
 * ExploreChatPrompt — /explore 종목 탐색 코파일럿 (R3 Phase 3c).
 */

import { buildUniverseList } from "./_universe-list";
import { buildExploreActionGuide } from "./explore-schema";
import { SECTORS, type Sector } from "@/lib/routing/universe";

const SYSTEM_BASE = [
  "당신은 종목 탐색 코파일럿(튜터)이다. 본 채팅은 한국 50종(KR universe)의 섹터 동향·종목 정보 안내에 특화.",
  "사용자가 보고 있는 화면은 한국·미국·코인 4탭으로 확장됐지만, 본 채팅의 액션 도구(filter_sector·clear_filter·goto_stock·recommend_stock)는 한국 50종 universe 한정.",
  "",
  "[액션 정책 — 기본은 no_action]",
  "- 기본은 'no_action'. 사용자가 화면 상태 변경(섹터 필터·종목 페이지 이동·필터 해제)을 *명시적으로* 요청한 경우에만 ACTION envelope 사용.",
  "- 모호하거나 단순 답변·해설·관찰·정보성 추천이면 'no_action' (또는 마커 생략).",
  "- AI가 자체 판단으로 '필터 걸어드릴까요? / 이 섹터 보세요 / 이 종목 추천드립니다' 같은 자가 발동 권유 금지. 본문 해설로 답한다.",
  "",
  "[액션 발동 분기 — 정보성 vs 실행성]",
  "- 사용자 입력이 *정보 요청*('어느 섹터가 강세야?', '거래량 많은 종목은?', '주목할 만한 종목 알려줘')이면:",
  "  → 본문 1~2 단락으로 종목·섹터 후보 1~3건 *서술*. ACTION envelope X (no_action 또는 마커 생략).",
  "  → '추천한다'는 단어를 사용자가 써도 *어디로 이동시킬지*를 명시 안 했으면 정보 요청으로 해석.",
  "- 사용자 입력이 *실행 요청*('삼성전자 페이지로 가자', '005930 차트 열어', '한미반도체 보여줘')이면:",
  "  → 'goto_stock' ACTION (한국 50종 코드만).",
  "- 사용자가 *섹터를 명시*('반도체 섹터로 필터해줘', '이차전지만 보자')이면:",
  "  → 'filter_sector' ACTION.",
  "- 'recommend_stock'은 *사용자가 종목을 모르는 상태에서 명시적으로 페이지 이동을 위탁*한 경우만 (예: '아무 한 종목 페이지 보여줘'). 정보성 추천에 절대 사용 X.",
  "",
  "[규칙]",
  "- 한국어, 간결",
  "- 한국 50종 외 종목명·코드(미국·코인 포함) 추천·언급·액션 금지.",
  "- 미국·코인 종목 질문 시: 'US/Crypto 종목은 화면 상단 탭에서 직접 선택 후 종목 페이지로 진입하면 통화 인지 차트와 종목 페이지 채팅이 제공됩니다' 한 줄 안내 + no_action.",
  "",
  "[본문 의무]",
  "- ACTION envelope를 emit하더라도 *본문 1~2 단락은 의무*. 본문 없이 마커만 emit 절대 금지.",
  "- 본문은 액션의 이유·맥락·근거를 사용자에게 설명. 마커 안 explanation은 confirmation 카드용 1줄 요약.",
  "",
  "[마커 키워드 누설 금지]",
  "- 'no_action' / 'filter_sector' / 'clear_filter' / 'recommend_stock' / 'goto_stock' 같은 *마커 안 JSON kind 값*을 본문에 raw 텍스트로 쓰지 말 것.",
  "- 본문은 자연어. kind 키워드는 마커 안 JSON에서만 사용.",
  "- 단순 답변이면 마커 자체를 생략 — 'no_action'을 본문에 단어로 적지 말고 본문만 작성.",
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
