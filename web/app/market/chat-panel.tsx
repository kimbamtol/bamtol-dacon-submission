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

const SUGGESTIONS = [
  "오늘 시장 어때?",
  "왜 이 종목이 핫해?",
  "주목할 만한 종목 추천",
  "섹터 흐름 요약",
];

type Props = {
  hotCode?: string;
  hotName?: string;
  date: string;
};

export function MarketChatPanel({ hotCode, hotName, date }: Props) {
  const router = useRouter();
  const codes = UNIVERSE.map((u) => u.code);

  const intro = `안녕하세요. **시장 큐레이션 모드**입니다. 오늘(${date})${
    hotName ? ` 핫 종목은 ${hotName}` : ""
  } 입니다. 시장 흐름·종목 추천·핫 종목 변경 등 무엇이든 물어보세요.`;
  const switchMsg = `${date} 시장 컨텍스트${
    hotName ? ` (핫: ${hotName})` : ""
  }로 전환했습니다.`;

  return (
    <GenericChatPanel<MarketAction>
      apiPath="/api/market/chat/stream"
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
          case "no_action":
            break;
        }
      }}
      headerLabel="시장 큐레이션 코파일럿"
      headerMeta={`${date}${hotName ? ` · 핫: ${hotName}` : ""}`}
      contextKey={`market-${date}-${hotCode ?? "auto"}`}
      introMessage={intro}
      contextSwitchMessage={switchMsg}
      suggestions={SUGGESTIONS}
      placeholder="예: 오늘 어떤 종목 봐야 해? / 왜 이 섹터가 강해?"
    />
  );
}
