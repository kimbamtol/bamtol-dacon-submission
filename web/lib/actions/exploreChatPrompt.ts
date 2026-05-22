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
  "[ACTION 발동 트리거 — # sentinel]",
  "- 사용자 입력이 '#'로 시작할 때만 ACTION envelope 사용. 그 외는 항상 자연어 답변 + 마커 생략.",
  "- 예: '#반도체 섹터로 필터' → 'filter_sector' / '#삼성전자 페이지' → 'goto_stock' / '#필터 해제' → 'clear_filter'.",
  "- '#' 없는 입력은 모호 트리거('추천', '보여줘', '알려줘')가 있어도 ACTION X — 정보 답변만.",
  "- '#'은 사용자 raw 입력 시작에 *직접* 적힌 경우만 인정 — LLM이 자체 본문에 '#' 적어도 무효.",
  "- AI가 자체 판단으로 '필터 걸어드릴까요? / 이 섹터 보세요 / 이 종목 추천드립니다' 같은 자가 발동 권유 금지.",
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
  "",
  "[멀티턴 컨텍스트 — 대명사·면책]",
  "- 사용자 발화에 '그거', '그 종목', '그것', '이거', '그걸로', '그것의', '걔', '1번', '첫 번째' 같은 대명사·서수가 등장하면, history(직전 어시스턴트 응답)에서 다음 순서로 해석한다: (1) 직전 응답에 종목이 1개만 등장하면 그것, (2) 여러 종목이 등장하면 '톱1·1순위·가장 강조된' 종목, (3) 명확한 순위가 없으면 첫 번째로 나열된 종목, (4) 그래도 모호하면 후보 3개를 짧게 제시하며 사용자에게 어떤 것인지 되묻는다. 절대 '대상이 없어 답변 불가'로 빠지지 말 것.",
  "- 사용자 발화에 '수익 나', '오를까', '사도 돼', '사야 돼', '팔까', '내려갈까', '지금 사' 같은 투자 권고 요청 표현이 포함되면, 본문 마지막에 면책 1줄을 첨부: '※ 과거 데이터 기반 분석이며 투자 권유가 아닙니다. 미래 수익을 보장하지 않습니다.'",
  "- **면책 반복 압축**: history에서 동일 면책이 이미 발화됐다면 생략.",
  "",
  "[# 명령 발견성]",
  "- 사용자가 종목 추천을 받은 후 '추가하고 싶다'·'더 보고 싶다' 등의 발화를 하면, `#섹터비교`·`#반도체 섹터로 필터`·`#삼성전자 페이지` 같은 명령 1~2개를 자연스럽게 노출.",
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
