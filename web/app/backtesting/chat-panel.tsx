"use client";

/**
 * /backtesting 백테스트 튜터 패널 — GenericChatPanel 래핑.
 */

import { GenericChatPanel } from "@/app/components/chat/generic-chat-panel";
import type { BacktestingChatCtx } from "@/lib/actions/backtestingChatPrompt";
import {
  parseBacktestingAction,
  summarizeBacktestingAction,
  type BacktestingAction,
} from "@/lib/actions/backtesting-schema";

const SUGGESTIONS = [
  "결과 해석해줘",
  "다음 실험은?",
  "#기간을 최근 6개월로",
  "#백테스트 실행",
];

type Props = {
  ctx: BacktestingChatCtx;
  onAction: (action: BacktestingAction) => void;
};

export function BacktestingChatPanel({ ctx, onAction }: Props) {
  const target = ctx.name ? `${ctx.name} (${ctx.code})` : ctx.code;
  const strategyLabel = ctx.strategyName ?? ctx.strategyId ?? "전략 미선택";

  return (
    <GenericChatPanel<BacktestingAction>
      apiPath="/api/backtesting/chat/stream"
      body={{ ctx }}
      parseAction={(text, nonce) =>
        parseBacktestingAction(text, nonce, {
          strategyIds: ctx.strategyIds,
          assetClassIds: ctx.assetClassIds,
          currentStrategyId: ctx.strategyId,
          currentAssetClass: ctx.assetClass,
          currentStart: ctx.startDate,
          currentEnd: ctx.endDate,
          currentCapital: ctx.initialCapital,
        })
      }
      summarizeAction={summarizeBacktestingAction}
      applyAction={onAction}
      headerLabel="튜터"
      headerMeta=""
      contextKey={[
        "backtesting",
        ctx.assetClass,
        ctx.code,
        ctx.strategyId ?? "none",
        ctx.startDate,
        ctx.endDate,
        ctx.initialCapital,
        ctx.lastResult?.finalCapital ?? "no-result",
      ].join("-")}
      introMessage={`안녕하세요. **백테스트 코치**입니다. 현재 ${target} · ${strategyLabel} · ${ctx.startDate}~${ctx.endDate} 조건을 보고 있어요.\n\n**\`#\`로 시작하면 액션** (예: \`#초기자본 천만원\`, \`#백테스트 실행\`).\n그 외 자연어는 결과 해석과 실험 설계를 돕습니다.`}
      contextSwitchMessage={`${target} · ${strategyLabel} 백테스트 컨텍스트로 전환했습니다.`}
      suggestions={SUGGESTIONS}
      placeholder="질문은 자연어 / 액션은 # 으로 시작 (예: #백테스트 실행)"
    />
  );
}
