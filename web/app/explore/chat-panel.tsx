"use client";

/**
 * /explore 종목 탐색 채팅 패널 (R3 Phase 3c).
 */

import { useRouter } from "next/navigation";
import { GenericChatPanel } from "@/app/components/chat/generic-chat-panel";
import {
  parseExploreAction,
  summarizeExploreAction,
  type ExploreAction,
} from "@/lib/actions/explore-schema";
import { UNIVERSE } from "@/lib/routing/universe";

// 정보성 칩 + #으로 시작하는 액션 칩 혼합 (#19 # sentinel).
// '#'로 시작하는 칩 클릭 시 ACTION envelope 발동, 그 외는 자연어 답변.
const SUGGESTIONS = [
  "오르는 섹터는?",
  "거래량 늘어난 종목은?",
  "#반도체로 필터",
  "#필터 해제",
];

type Props = {
  /** /explore 페이지의 현재 섹터 필터 — KR universe sector enum 또는 undefined.
   * Sector 타입 강제 X — page.tsx의 sp.sector는 string이라 그대로 받고
   * parseExploreAction 안에서 sector 검증. */
  selectedSector?: string;
};

export function ExploreChatPanel({ selectedSector }: Props) {
  const router = useRouter();
  const codes = UNIVERSE.map((u) => u.code);

  return (
    <GenericChatPanel<ExploreAction>
      apiPath="/api/explore/chat/stream"
      dangerousKinds={["recommend_stock"]}
      body={{ selectedSector }}
      parseAction={(text, nonce) =>
        parseExploreAction(text, nonce, codes, {
          currentSector: selectedSector,
        })
      }
      summarizeAction={summarizeExploreAction}
      applyAction={(a) => {
        switch (a.kind) {
          case "filter_sector":
            router.push(`/explore?sector=${encodeURIComponent(a.sector)}`);
            break;
          case "clear_filter":
            router.push("/explore");
            break;
          case "recommend_stock":
          case "goto_stock":
            router.push(`/stock/${a.code}`);
            break;
          case "no_action":
            break;
        }
      }}
      headerLabel="튜터"
      headerMeta=""
      contextKey={`explore-${selectedSector ?? "all"}`}
      introMessage={`안녕하세요. **종목 탐색 모드**입니다. 한국 50종 universe를 둘러보고 있어요${
        selectedSector ? ` (현재 ${selectedSector} 섹터 필터 활성)` : ""
      }.\n\n**\`#\`로 시작하면 액션** (예: \`#반도체로 필터\`, \`#삼성전자 페이지\`).\n그 외 자연어는 정보 답변.`}
      contextSwitchMessage={
        selectedSector
          ? `${selectedSector} 섹터 필터로 전환했습니다.`
          : "전체 종목으로 필터를 해제했습니다."
      }
      suggestions={SUGGESTIONS}
      placeholder="질문은 자연어 / 액션은 # 으로 시작 (예: #반도체로 필터)"
    />
  );
}
