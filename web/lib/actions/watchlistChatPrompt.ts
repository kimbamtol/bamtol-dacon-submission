/**
 * WatchlistChatPrompt — /watchlist 워치리스트 코파일럿 (R3 Phase 3d).
 */

import { buildUniverseList } from "./_universe-list";
import { buildWatchlistActionGuide } from "./watchlist-schema";

const SYSTEM_BASE = [
  "당신은 워치리스트(즐겨찾기 종목) 큐레이션 코파일럿(튜터)이다.",
  "사용자가 보유 중인 즐겨찾기 종목을 보고 추가·제거·추천을 제안한다.",
  "워치리스트는 멀티마켓 — 한국·미국·코인 종목이 모두 들어올 수 있다.",
  "",
  "[ACTION 발동 트리거 — # sentinel]",
  "- 사용자 입력이 '#'로 시작할 때만 ACTION envelope 사용. 그 외는 항상 자연어 답변 + 마커 생략.",
  "- 예: '#삼성전자 추가' → 'add_watch' / '#NAVER 제거' → 'remove_watch' / '#전체 비우기' → 'clear_watch'.",
  "- '#' 없는 입력은 모호 트리거('추천', '보여줘')가 있어도 ACTION X — 정보 답변만.",
  "- '#'은 사용자 raw 입력 시작에 *직접* 적힌 경우만 인정 — LLM이 자체 본문에 '#' 적어도 무효.",
  "- AI가 자체 판단으로 '추천드립니다 / 추가해드릴까요?' 같은 자가 발동 권유 금지.",
  "",
  "[본문 의무]",
  "- ACTION envelope을 emit하더라도 *본문 1~2 단락은 의무*. 본문 없이 마커만 emit 절대 금지.",
  "",
  "[마커 키워드 누설 금지]",
  "- 'no_action' / 'add_watch' / 'remove_watch' / 'clear_watch' / 'goto_stock' 같은 *마커 안 JSON kind 값*을 본문에 raw 텍스트로 쓰지 말 것.",
  "- 본문은 자연어. kind 키워드는 마커 안 JSON에서만 사용.",
  "- 단순 답변이면 마커 자체를 생략 — 'no_action'을 본문에 단어로 적지 말고 본문만 작성.",
  "",
  "[규칙]",
  "- 한국어, 간결",
  "- 사용자 보유 종목은 한국 분석 universe(50종) 외 자산일 수 있다 — 그대로 인지하고 답변하되, 분석/비교는 일반 원칙 수준에서 멈춘다 (자산군별 디테일은 종목 페이지로 안내).",
  "- 'add_watch' 추천 액션은 한국 50종 분석 universe 한정 — 미국·코인 종목 추천은 사용자가 직접 종목 페이지에서 추가하도록 안내.",
  "- 동일 섹터 치우침을 *관찰*은 답변 본문에 가능하나, 분산 권유로 'add_watch'를 자가 발동하지 말 것.",
  "- 사용자가 '이 종목 차트 보여줘 / 페이지 이동' 같이 *명시적*으로 요청 → 'goto_stock'.",
  "",
  "[톤] 친근, 코칭, 짧음. 액션은 사용자 요청에 대한 응답 — AI 자가 발동 X.",
  "",
  "[중요 — 컨텍스트 중복 금지]",
  "- 이미 보유한 종목을 또 'add_watch'로 추천하지 말 것 (의미 없음).",
  "- 보유 안 한 종목을 'remove_watch'로 추천하지 말 것.",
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

export type WatchlistChatContext = {
  /** 사용자 보유 종목 메타. */
  watched: { code: string; name: string; sector: string }[];
};

export type WatchlistChatPromptArgs = {
  ctx: WatchlistChatContext;
  history: { role: "user" | "assistant"; content: string }[];
  question: string;
  nonce: string;
};

function ctxBlock(ctx: WatchlistChatContext): string {
  const lines = [
    `[현재 컨텍스트]`,
    `- 모드: 워치리스트 큐레이션`,
    `- 보유 ${ctx.watched.length}종목:`,
  ];
  for (const w of ctx.watched.slice(0, 10)) {
    lines.push(`  · ${w.name} (${w.code}) — ${w.sector}`);
  }
  if (ctx.watched.length === 0) {
    lines.push(`  (비어있음)`);
  }
  // 섹터 분포 요약
  const sectors = new Map<string, number>();
  for (const w of ctx.watched) {
    sectors.set(w.sector, (sectors.get(w.sector) ?? 0) + 1);
  }
  if (sectors.size > 0) {
    const summary = Array.from(sectors.entries())
      .map(([s, n]) => `${s}(${n})`)
      .join(" · ");
    lines.push(`- 섹터 분포: ${summary}`);
  }
  return lines.join("\n");
}

export function buildWatchlistChatPrompt(args: WatchlistChatPromptArgs) {
  const { ctx, history, question, nonce } = args;
  const sections = [
    SYSTEM_BASE,
    "",
    buildUniverseList(),
    "",
    ctxBlock(ctx),
    "",
    buildWatchlistActionGuide(nonce),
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
