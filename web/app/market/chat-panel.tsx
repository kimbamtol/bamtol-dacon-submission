"use client";

/**
 * /market 시장 큐레이션 채팅 패널 (R3 Phase 3a) — GenericChatPanel 래핑.
 */

import { useRouter } from "next/navigation";
import { GenericChatPanel } from "@/app/components/chat/generic-chat-panel";
import {
  parseMarketAction,
  summarizeMarketAction,
  type MarketAction,
} from "@/lib/actions/market-schema";
import { UNIVERSE } from "@/lib/routing/universe";

// 정보성 칩 + #으로 시작하는 액션 칩 혼합 (#19 # sentinel).
const SUGGESTIONS = [
  "오늘 시장 어때?",
  "코인 시장은?",
  "섹터 흐름 요약",
  "#한미반도체 강조",
];

type Props = {
  hotCode?: string;
  hotName?: string;
  date: string;
  /** 표시 universe (KR 50 + US + Crypto). server에서 합쳐 전달 (#22). 없으면 KR만. */
  allowedCodes?: readonly string[];
};

export function MarketChatPanel({ hotCode, hotName, date, allowedCodes }: Props) {
  const router = useRouter();
  const codes = allowedCodes ?? UNIVERSE.map((u) => u.code);

  const intro = `안녕하세요. **시장 큐레이션 모드**입니다. 오늘(${date})${
    hotName ? ` 핫 종목은 ${hotName}` : ""
  } 입니다.\n\n**\`#\`로 시작하면 액션** (예: \`#한미반도체 강조\`, \`#삼성전자 페이지\`).\n그 외 자연어는 정보 답변.`;
  const switchMsg = `${date} 시장 컨텍스트${
    hotName ? ` (핫: ${hotName})` : ""
  }로 전환했습니다.`;

  return (
    <GenericChatPanel<MarketAction>
      apiPath="/api/market/chat/stream"
      dangerousKinds={["recommend_stock"]}
      body={{ hotCode }}
      parseAction={(text, nonce) =>
        parseMarketAction(text, nonce, codes, { currentHotCode: hotCode })
      }
      summarizeAction={summarizeMarketAction}
      applyAction={(a) => {
        switch (a.kind) {
          case "highlight_hot":
            router.push(`/market?hot=${a.code}`);
            break;
          case "recommend_stock":
          case "goto_stock":
            router.push(`/stock/${a.code}`);
            break;
          case "show_sector_corr":
            router.push(`/market?show_corr=${encodeURIComponent(a.sector)}${hotCode ? `&hot=${hotCode}` : ""}`);
            break;
          case "no_action":
            break;
        }
      }}
      headerLabel="튜터"
      headerMeta=""
      contextKey={`market-${date}-${hotCode ?? "auto"}`}
      introMessage={intro}
      contextSwitchMessage={switchMsg}
      suggestions={SUGGESTIONS}
      placeholder="질문은 자연어 / 액션은 # 으로 시작 (예: #한미반도체 강조)"
    />
  );
}
