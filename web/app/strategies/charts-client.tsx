"use client";

/**
 * /strategies 차트 — 가격 기반 + BUY/SELL 마커 + 자본 subpane (R3 Phase 1).
 *
 * 메인 pane(0): 종목 close 가격 라인 + 거래 마커 (가격 위치에 정확히 매핑).
 *   - BUY = belowBar 녹색 ▲ + 텍스트 "B 100주"
 *   - SELL = aboveBar 빨강 ▼ + 텍스트 "S +5.2%" (직전 매수 대비 손익률)
 * 보조 pane(1): 전략 자본 곡선 vs Buy&Hold 베이스라인 (같은 KRW축).
 *
 * 가격 데이터: 클라이언트가 /api/stock/[code]/ohlcv?interval=1D 를 fetch.
 *   - 실패 시 메인 pane 비워두고 에러 표시 + 자본 subpane만 렌더 (graceful degrade).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineData,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import type { EquityPoint, Trade } from "@/lib/backtest/types";

const STRATEGY_COLOR = "#4F58B8"; // brand
const BASELINE_COLOR = "#94a3b8"; // neutral
const PRICE_COLOR = "#1a1d24"; // text-primary
const POSITIVE = "#1E9E5E";
const NEGATIVE = "#D33A3A";
const BORDER = "#dde2ec";

type ApiBar = {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
type ApiResp = {
  code: string;
  name: string;
  interval: string;
  source: "db" | "fixture";
  bars: ApiBar[];
  count: number;
};

type Props = {
  /** 백테스트 대상 종목. 가격 차트 fetch에 사용. */
  stockCode: string;
  equity: EquityPoint[];
  baseline: EquityPoint[];
  trades?: Trade[];
  minHeight?: number;
};

type PriceState =
  | { kind: "loading" }
  | { kind: "ready"; bars: ApiBar[]; source: "db" | "fixture" }
  | { kind: "error"; message: string };

export function StrategyCharts({
  stockCode,
  equity,
  baseline,
  trades,
  minHeight = 380,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const strategySeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const baselineSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  const [priceState, setPriceState] = useState<PriceState>({ kind: "loading" });

  // marker hover tooltip — id로 trade lookup
  const tradeByMarkerId = useRef<
    Map<string, { trade: Trade; pl: number | null }>
  >(new Map());
  const [hover, setHover] = useState<{
    trade: Trade;
    pl: number | null;
    x: number;
    y: number;
  } | null>(null);

  // 가격 데이터 fetch (stockCode 변경 시)
  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    setPriceState({ kind: "loading" });
    fetch(`/api/stock/${stockCode}/ohlcv?interval=1D`, {
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as ApiResp;
      })
      .then((d) => {
        if (aborted) return;
        setPriceState({ kind: "ready", bars: d.bars, source: d.source });
      })
      .catch((e: unknown) => {
        if (aborted) return;
        if (e instanceof DOMException && e.name === "AbortError") return;
        setPriceState({
          kind: "error",
          message: e instanceof Error ? e.message : String(e),
        });
      });
    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [stockCode]);

  // chart init (mount 1회) — 2 pane.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: "transparent" },
        textColor: "#444a57",
        fontFamily:
          'Pretendard, Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
        fontSize: 11,
        panes: { separatorColor: "rgba(15,17,23,0.08)", separatorHoverColor: "rgba(15,17,23,0.18)" },
      },
      grid: {
        vertLines: { color: "rgba(15,17,23,0.04)" },
        horzLines: { color: "rgba(15,17,23,0.06)" },
      },
      rightPriceScale: { borderColor: BORDER },
      timeScale: { borderColor: BORDER, rightOffset: 4 },
      crosshair: { mode: 1 },
    });
    chartRef.current = chart;

    // pane 0: 가격 (메인)
    const price = chart.addSeries(
      LineSeries,
      {
        color: PRICE_COLOR,
        lineWidth: 2,
        lastValueVisible: true,
        priceLineVisible: false,
        priceFormat: { type: "price", precision: 0, minMove: 1 },
      },
      0,
    );
    // pane 1: 자본 곡선 — 전략 + B&H
    const strategy = chart.addSeries(
      LineSeries,
      {
        color: STRATEGY_COLOR,
        lineWidth: 2,
        lastValueVisible: true,
        priceLineVisible: false,
        priceFormat: { type: "price", precision: 0, minMove: 1 },
      },
      1,
    );
    const baseline_ = chart.addSeries(
      LineSeries,
      {
        color: BASELINE_COLOR,
        lineWidth: 1,
        lastValueVisible: true,
        priceLineVisible: false,
        priceFormat: { type: "price", precision: 0, minMove: 1 },
      },
      1,
    );
    priceSeriesRef.current = price;
    strategySeriesRef.current = strategy;
    baselineSeriesRef.current = baseline_;

    // pane 비율 — pane 0 더 크게.
    try {
      const panes = chart.panes();
      if (panes.length >= 2) {
        panes[0].setHeight(minHeight * 0.62);
        panes[1].setHeight(minHeight * 0.38);
      }
    } catch {
      // pane API 변경 시 무시.
    }

    const ro = new ResizeObserver(() => {
      if (chartRef.current && el.clientWidth > 0 && el.clientHeight > 0) {
        chartRef.current.resize(el.clientWidth, el.clientHeight);
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      try {
        markersRef.current?.detach();
      } catch {
        // ignore
      }
      chart.remove();
      chartRef.current = null;
      priceSeriesRef.current = null;
      strategySeriesRef.current = null;
      baselineSeriesRef.current = null;
      markersRef.current = null;
    };
  }, [minHeight]);

  // 가격 데이터 → pane 0
  useEffect(() => {
    const price = priceSeriesRef.current;
    if (!price) return;
    if (priceState.kind !== "ready") {
      price.setData([]);
      return;
    }
    const data: LineData[] = priceState.bars.map((b) => ({
      time: b.time as Time,
      value: b.close,
    }));
    price.setData(data);
  }, [priceState]);

  // 자본 곡선 → pane 1
  useEffect(() => {
    const strategy = strategySeriesRef.current;
    const baseline_ = baselineSeriesRef.current;
    if (!strategy || !baseline_) return;
    strategy.setData(equity.map(([t, v]) => ({ time: t as Time, value: v })));
    baseline_.setData(baseline.map(([t, v]) => ({ time: t as Time, value: v })));
  }, [equity, baseline]);

  // 거래 마커 — 가격 시리즈에 attach. trades.date를 가격 시간축에 매핑.
  useEffect(() => {
    const price = priceSeriesRef.current;
    if (!price) return;
    if (!trades || trades.length === 0 || priceState.kind !== "ready") {
      if (markersRef.current) markersRef.current.setMarkers([]);
      return;
    }
    const priceDates = new Set(priceState.bars.map((b) => String(b.time)));
    const sortedTrades = [...trades].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.side === b.side ? 0 : a.side === "BUY" ? -1 : 1),
    );
    // BUY/SELL pair → 손익 색상 판정. text는 "B"/"S" 한 글자 (overlap 최소).
    // 상세는 hover tooltip + 하단 거래 표.
    tradeByMarkerId.current.clear();
    let lastBuyPrice: number | null = null;
    const markers: (SeriesMarker<Time> & { id: string })[] = [];
    sortedTrades.forEach((t, idx) => {
      if (!priceDates.has(t.date)) return;
      const id = `trade-${idx}-${t.date}-${t.side}`;
      if (t.side === "BUY") {
        lastBuyPrice = t.price;
        tradeByMarkerId.current.set(id, { trade: t, pl: null });
        markers.push({
          id,
          time: t.date as Time,
          position: "belowBar",
          color: POSITIVE,
          shape: "arrowUp",
          text: "B",
        });
      } else {
        const pl =
          lastBuyPrice && lastBuyPrice > 0
            ? ((t.price - lastBuyPrice) / lastBuyPrice) * 100
            : null;
        tradeByMarkerId.current.set(id, { trade: t, pl });
        markers.push({
          id,
          time: t.date as Time,
          position: "aboveBar",
          color: pl != null && pl >= 0 ? POSITIVE : NEGATIVE,
          shape: "arrowDown",
          text: "S",
        });
        lastBuyPrice = null;
      }
    });
    if (!markersRef.current) {
      markersRef.current = createSeriesMarkers(price, markers);
    } else {
      markersRef.current.setMarkers(markers);
    }
    chartRef.current?.timeScale().fitContent();
  }, [trades, priceState]);

  // crosshair subscribe — 마커 hover 시 tooltip 표시
  useEffect(() => {
    const chart = chartRef.current;
    const container = containerRef.current;
    if (!chart || !container) return;
    const handler = (param: {
      hoveredInfo?: { objectKind?: string; objectId?: unknown };
      point?: { x: number; y: number };
    }) => {
      const info = param.hoveredInfo;
      if (info?.objectKind === "series-marker" && typeof info.objectId === "string") {
        const entry = tradeByMarkerId.current.get(info.objectId);
        if (entry && param.point) {
          setHover({
            trade: entry.trade,
            pl: entry.pl,
            x: param.point.x,
            y: param.point.y,
          });
          return;
        }
      }
      setHover(null);
    };
    chart.subscribeCrosshairMove(handler);
    return () => {
      try {
        chart.unsubscribeCrosshairMove(handler);
      } catch {
        // chart may be removed already
      }
    };
  }, []);

  const buyCount = useMemo(
    () => (trades ? trades.filter((t) => t.side === "BUY").length : 0),
    [trades],
  );
  const sellCount = useMemo(
    () => (trades ? trades.filter((t) => t.side === "SELL").length : 0),
    [trades],
  );

  const sourceLabel =
    priceState.kind === "ready"
      ? priceState.source === "db"
        ? "KIS Open API"
        : "대체 산출 데이터"
      : "—";

  return (
    <div className="strategy-chart-pane">
      <div className="lwc-line-legend strategy-chart-legend">
        <span className="lwc-legend-item">
          <span className="lwc-legend-dot" style={{ background: PRICE_COLOR }} />
          <strong>가격</strong> ({sourceLabel})
        </span>
        <span className="lwc-legend-item">
          <span className="lwc-legend-dot" style={{ background: STRATEGY_COLOR }} />
          전략 자본
        </span>
        <span
          className="lwc-legend-item"
          title="기준선 — 동일 종목을 1주차에 매수하고 1년간 그대로 보유했을 때의 자본 곡선 (벤치마크)"
        >
          <span className="lwc-legend-dot" style={{ background: BASELINE_COLOR }} />
          기준선 (단순 보유)
        </span>
        {trades && trades.length > 0 && (
          <>
            <span className="lwc-legend-item">
              <span className="lwc-marker-arrow" style={{ color: POSITIVE }}>
                ▲
              </span>
              매수 {buyCount}건
            </span>
            <span className="lwc-legend-item">
              <span className="lwc-marker-arrow" style={{ color: NEGATIVE }}>
                ▼
              </span>
              매도 {sellCount}건 (수익=녹·손실=빨강)
            </span>
          </>
        )}
      </div>
      {priceState.kind === "error" && (
        <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
          ⚠ 가격 데이터 로드 실패: {priceState.message}. 자본 곡선만 표시합니다.
        </div>
      )}
      <div className="lwc-line-canvas-wrap">
        <div
          ref={containerRef}
          className="lwc-line-canvas"
          style={{ minHeight }}
        />
        {hover && <MarkerTooltip hover={hover} />}
      </div>
      <div className="muted strategy-chart-disclaimer">
        ⚠ 데이터 한계 — KIS 1Y 스냅샷. 가격 궤적이 비현실적인 종목이 있어 기준선이
        매우 높게 나올 수 있습니다. 결과는 전략 간 상대 비교 용도로만 해석하세요.
      </div>
    </div>
  );
}

function MarkerTooltip({
  hover,
}: {
  hover: { trade: Trade; pl: number | null; x: number; y: number };
}) {
  const { trade, pl } = hover;
  const isBuy = trade.side === "BUY";
  const sign = pl != null ? (pl >= 0 ? "+" : "−") : "";
  const plText = pl != null ? `${sign}${Math.abs(pl).toFixed(2)}%` : null;
  // hover.x/y는 chart container 기준 좌표. tooltip을 마커 옆에 배치 + 컨테이너 우측 넘침 방지.
  const left = hover.x + 12;
  const top = hover.y - 8;
  return (
    <div
      className={`marker-tooltip ${isBuy ? "marker-tooltip-buy" : "marker-tooltip-sell"}`}
      style={{ left, top }}
      role="tooltip"
    >
      <div className="marker-tooltip-head">
        <span className="marker-tooltip-side">{isBuy ? "매수" : "매도"}</span>
        <span className="marker-tooltip-date">{trade.date}</span>
      </div>
      <div className="marker-tooltip-body">
        <div>
          <span className="dim">수량</span>{" "}
          <span className="num">{trade.quantity.toLocaleString("ko-KR")}주</span>
        </div>
        <div>
          <span className="dim">체결가</span>{" "}
          <span className="num">
            {trade.price.toLocaleString("ko-KR", { maximumFractionDigits: 0 })} KRW
          </span>
        </div>
        {!isBuy && plText && (
          <div>
            <span className="dim">손익</span>{" "}
            <span className={`num ${pl != null && pl >= 0 ? "pos" : "neg"}`}>
              {plText}
            </span>
          </div>
        )}
        <div className="dim small">
          수수료 {trade.commission.toLocaleString("ko-KR", { maximumFractionDigits: 0 })} ·
          세금 {trade.tax.toLocaleString("ko-KR", { maximumFractionDigits: 0 })}
        </div>
      </div>
    </div>
  );
}

