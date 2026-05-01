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
  "[규칙]",
  "- 한국어, 간결",
  "- 사용자 보유 종목은 한국 분석 universe(50종) 외 자산일 수 있다 — 그대로 인지하고 답변하되, 분석/비교는 일반 원칙 수준에서 멈춘다 (자산군별 디테일은 종목 페이지로 안내).",
  "- 'add_watch' 추천 액션은 한국 50종 분석 universe 한정 — 미국·코인 종목 추천은 'goto_stock'으로 종목 페이지 진입 안내.",
  "- 동일 섹터에 너무 치우치면 분산 권유",
  "- 사용자가 차트 보러 가면 'goto_stock'",
  "",
  "[톤] 친근, 코칭, 짧음.",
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
