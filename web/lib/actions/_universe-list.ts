/**
 * universe 코드 list — 시스템 프롬프트에 inject해 LLM hallucination 차단.
 * "005930 삼성전자 / 000660 SK하이닉스 / ..." 한 문자열로 build.
 */

import { UNIVERSE } from "@/lib/routing/universe";

export function buildUniverseList(): string {
  // section header + 코드 list (5종목/줄)
  const lines: string[] = ["[허용 종목 코드 — 이 50종목 외 코드/종목명 절대 금지]"];
  const items = UNIVERSE.map((u) => `${u.code} ${u.name}`);
  // 5개씩 줄로
  for (let i = 0; i < items.length; i += 5) {
    lines.push("  " + items.slice(i, i + 5).join(" · "));
  }
  return lines.join("\n");
}
