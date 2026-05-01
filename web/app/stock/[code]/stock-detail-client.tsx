"use client";

/**
 * StockDetailClient — 종목 차트 + AI 채팅 + 분석 카드 슬롯.
 *
 * 상태 관리(controlled):
 *   - timeframe(시간프레임): 차트 toolbar + 채팅 액션 모두 변경 가능 → 부모 보유.
 *   - activeIds(보조지표): 차트 indicator-toolbar + 채팅 액션 모두 변경.
 *   - slotCards: 채팅에서 "위젯 추가" 요청 시 본 슬롯에 카드 append (시연용 데모 카드).
 *
 * 채팅 액션 dispatch:
 *   - chart_action.ops → setTimeframe / addIndicator / removeIndicator / clearOverlays
 *   - widget_append → 슬롯에 데모 카드 추가 (sourceId 기준 친근 라벨)
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  isIndicatorId,
  type IndicatorId,
} from "@/lib/indicators/registry";
import type { ChatAction, Timeframe } from "@/lib/actions/schema";
import type { Currency } from "@/lib/data/stock-meta";
// sector는 KR universe 의 Sector 외에 DB-backed US/Crypto sector 문자열도 받음.
import { ChatPanel } from "./chat-panel";

/** widget_append sourceId → 사용자 친화 라벨·설명. */
const SLOT_LABELS: Record<string, { name: string; desc: string }> = {
  A4: { name: "섹터 비교", desc: "동일 섹터 종목 평균과 비교한 결과" },
  A5: { name: "종목 순위", desc: "선정 50종목 중 이상치 종목 랭킹" },
  A6: { name: "상관관계", desc: "관련 종목 간 상관계수 히트맵" },
  A7: { name: "변동성·모멘텀", desc: "50종목 변동성-모멘텀 산포도" },
  A8: { name: "전략 백테스트", desc: "이 종목에 적용한 전략 백테스트 요약" },
  W3: { name: "워치리스트 비교", desc: "내 워치리스트 종목과 비교" },
};

type SlotCard = {
  id: string;
  sourceId: string;
  name: string;
  desc: string;
  reason: string;
};

const ChartClient = dynamic(
  () => import("./chart-client").then((m) => m.ChartClient),
  {
    ssr: false,
    loading: () => <div className="chart-loading muted">차트 초기화 중…</div>,
  },
);

const STORAGE_INDICATORS = "stock-indicators";
const STORAGE_TIMEFRAME = "stock-timeframe";

type Props = {
  stockCode: string;
  stockName: string;
  sector: string;
  /** 종목 native 통화. KR=KRW, US/Crypto=USD. */
  nativeCurrency: Currency;
  /** 사용자가 선택한 표시 통화. KRW 자산은 KRW로 고정. */
  displayCurrency: Currency;
  /** USD/KRW 환율. native==='USD' && display==='KRW'일 때 차트 OHLC × fxRate. */
  fxRate: number;
};

function loadIndicators(): IndicatorId[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_INDICATORS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is IndicatorId => typeof x === "string" && isIndicatorId(x),
    );
  } catch {
    return [];
  }
}

function loadTimeframe(): Timeframe {
  if (typeof window === "undefined") return "1D";
  try {
    const raw = window.localStorage.getItem(STORAGE_TIMEFRAME);
    if (raw && /^(5m|30m|1h|1D|1W|1MO)$/.test(raw)) {
      return raw as Timeframe;
    }
  } catch {
    // ignore
  }
  return "1D";
}

export function StockDetailClient({
  stockCode,
  stockName,
  sector,
  nativeCurrency,
  displayCurrency,
  fxRate,
}: Props) {
  const [timeframe, setTimeframe] = useState<Timeframe>("1D");
  const [activeIds, setActiveIds] = useState<IndicatorId[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [slotCards, setSlotCards] = useState<SlotCard[]>([]);

  // localStorage hydrate (mount 1회)
  useEffect(() => {
    setTimeframe(loadTimeframe());
    setActiveIds(loadIndicators());
    setHydrated(true);
  }, []);

  // 영속
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_INDICATORS, JSON.stringify(activeIds));
    } catch {
      // ignore
    }
  }, [activeIds, hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_TIMEFRAME, timeframe);
    } catch {
      // ignore
    }
  }, [timeframe, hydrated]);

  // 채팅 액션 → 차트 / 슬롯 dispatch
  const dispatchAction = useCallback(
    (action: ChatAction) => {
      if (action.kind === "chart_action") {
        let nextIds = activeIds;
        let nextTf = timeframe;
        for (const op of action.ops) {
          switch (op.op) {
            case "addOverlay":
              if (!nextIds.includes(op.indicator)) nextIds = [...nextIds, op.indicator];
              break;
            case "removeOverlay":
              nextIds = nextIds.filter((id) => id !== op.indicator);
              break;
            case "clearOverlays":
              nextIds = [];
              break;
            case "changeTimeframe":
              nextTf = op.timeframe;
              break;
          }
        }
        if (nextIds !== activeIds) setActiveIds(nextIds);
        if (nextTf !== timeframe) setTimeframe(nextTf);
        return;
      }
      if (action.kind === "widget_append") {
        const meta = SLOT_LABELS[action.sourceId];
        if (!meta) return;
        // 같은 sourceId 카드는 1개만 — 중복 추가 X.
        if (slotCards.some((c) => c.sourceId === action.sourceId)) return;
        setSlotCards((prev) => [
          ...prev,
          {
            id: `slot-${action.sourceId}-${Date.now()}`,
            sourceId: action.sourceId,
            name: meta.name,
            desc: meta.desc,
            reason: action.explanation,
          },
        ]);
      }
    },
    [activeIds, timeframe, slotCards],
  );

  const removeCard = useCallback((id: string) => {
    setSlotCards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return (
    <section className="stock-grid">
      <div className="stock-chart-area">
        <div className="card stock-chart-card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">CHART</span>메인 차트
            </div>
            <div className="card-meta">
              {stockName} · {stockCode}
            </div>
          </div>
          <ChartClient
            stockCode={stockCode}
            interval={timeframe}
            onIntervalChange={setTimeframe}
            activeIds={activeIds}
            onActiveIdsChange={setActiveIds}
            nativeCurrency={nativeCurrency}
            displayCurrency={displayCurrency}
            fxRate={fxRate}
          />
        </div>

        <div className="card stock-widgets-slot">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">+</span>분석 카드
            </div>
            <div className="card-meta">
              {slotCards.length > 0
                ? `${slotCards.length}개 카드 추가됨`
                : "AI에게 분석 카드 추가를 요청해 보세요"}
            </div>
          </div>
          {slotCards.length === 0 ? (
            <div className="muted slot-empty">
              우측 AI 채팅에서 <strong>“섹터 평균 보여줘”</strong>,{" "}
              <strong>“비슷한 종목과 비교”</strong>,{" "}
              <strong>“상관관계 분석”</strong>처럼 요청하면 이 영역에 분석 카드가
              추가됩니다.
            </div>
          ) : (
            <div className="slot-cards">
              {slotCards.map((c) => (
                <div key={c.id} className="slot-card">
                  <div className="slot-card-head">
                    <span className="slot-card-name">{c.name}</span>
                    <button
                      type="button"
                      className="slot-card-remove"
                      onClick={() => removeCard(c.id)}
                      title="카드 제거"
                    >
                      ×
                    </button>
                  </div>
                  <div className="slot-card-desc muted">{c.desc}</div>
                  {c.reason && (
                    <div className="slot-card-reason">
                      <span className="dim">AI 추천 이유</span>{" "}
                      <span>{c.reason}</span>
                    </div>
                  )}
                  <div className="slot-card-foot dim">
                    데모 카드 — 실 데이터 연결은 후속 단계
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <aside className="stock-chat-area">
        <ChatPanel
          stockCode={stockCode}
          stockName={stockName}
          sector={sector}
          timeframe={timeframe}
          activeIndicators={activeIds}
          onAction={dispatchAction}
        />
      </aside>
    </section>
  );
}
