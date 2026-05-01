/**
 * universe 코드 list — 시스템 프롬프트에 inject해 LLM hallucination 차단.
 * "005930 삼성전자 / 000660 SK하이닉스 / ..." 한 문자열로 build.
 */

import { UNIVERSE } from "@/lib/routing/universe";

export function buildUniverseList(): string {
  // section header + 코드 list (5종목/줄)
  // 한국 분석 universe(50종) — 추천·액션 allowlist. 각 채널은 자체 OUT_OF_SCOPE 규칙을
  // 시스템 메시지에 별도로 명시(stockChatPrompt KRW 분기 / exploreChatPrompt 한국 한정
  // 명시 / marketChatPrompt 한국 추천 도구 한정 / watchlistChatPrompt add_watch 한정).
  const lines: string[] = ["[한국 분석 universe — 추천·액션 allowlist (코드/종목명)]"];
  const items = UNIVERSE.map((u) => `${u.code} ${u.name}`);
  // 5개씩 줄로
  for (let i = 0; i < items.length; i += 5) {
    lines.push("  " + items.slice(i, i + 5).join(" · "));
  }
  return lines.join("\n");
}
