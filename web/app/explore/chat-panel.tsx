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
import { UNIVERSE, type Sector } from "@/lib/routing/universe";

const SUGGESTIONS = [
  "오르는 섹터는?",
  "반도체 종목만 보여줘",
  "주목할 종목 추천",
  "필터 해제",
];

type Props = {
  selectedSector?: Sector;
};

export function ExploreChatPanel({ selectedSector }: Props) {
  const router = useRouter();
  const codes = UNIVERSE.map((u) => u.code);

  return (
    <GenericChatPanel<ExploreAction>
      apiPath="/api/explore/chat/stream"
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
      headerLabel="종목 탐색 코파일럿"
      headerMeta={selectedSector ? `섹터: ${selectedSector}` : "전체 50종목"}
      contextKey={`explore-${selectedSector ?? "all"}`}
      introMessage={`안녕하세요. **종목 탐색 모드**입니다. 50종목 universe를 둘러보고 있어요${
        selectedSector ? ` (현재 ${selectedSector} 섹터 필터 활성)` : ""
      }. 섹터 추천·종목 추천·필터 변경을 도와드릴게요.`}
      contextSwitchMessage={
        selectedSector
          ? `${selectedSector} 섹터 필터로 전환했습니다.`
          : "전체 종목으로 필터를 해제했습니다."
      }
      suggestions={SUGGESTIONS}
      placeholder="예: 오르는 섹터는? / 반도체 종목 추천"
    />
  );
}
