"use client";

/**
 * /backtesting 차트 — pane 0 가격+B/S 마커, pane 1 전략 자본 (단일 라인).
 *
 * /strategies StrategyCharts와 유사하지만 baseline 곡선은 그리지 않는다 (사용자
 * 요청: baseline은 차트에 안 그리고 KPI 박스로만 비교).
 */

import { useEffect, useRef, useState } from "react";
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
import type { Trade, EquityPoint } from "@/lib/backtest/types";

function fmtKrw(n: number): string {
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}
function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
function fmtMoney(n: number, currency: "KRW" | "USD"): string {
  return currency === "USD" ? fmtUsd(n) : fmtKrw(n);
}

const STRATEGY_COLOR = "#4F58B8";
const BASELINE_COLOR = "#94a3b8";
const PRICE_COLOR = "#1a1d24";
const POSITIVE = "#1E9E5E";
const NEGATIVE = "#D33A3A";
const BORDER = "#dde2ec";

type Props = {
  priceLine: { time: string; value: number }[];
  equityCurve: EquityPoint[];
  baselineCurve: EquityPoint[];
  trades: Trade[];
  minHeight?: number;
  /** 자산군 통화 — tooltip 가격/수수료/세금/손익 표기 분기 (#32). 기본 KRW. */
  currency?: "KRW" | "USD";
};

export function BacktestingChart({
  priceLine,
  equityCurve,
  baselineCurve,
  trades,
  minHeight = 380,
  currency = "KRW",
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const equitySeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const baselineSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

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

  // chart init.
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
        panes: {
          separatorColor: "rgba(15,17,23,0.08)",
          separatorHoverColor: "rgba(15,17,23,0.18)",
        },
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
    const equity = chart.addSeries(
      LineSeries,
      {
        color: STRATEGY_COLOR,
        lineWidth: 2,
        lastValueVisible: true,
        priceLineVisible: false,
        priceFormat: { type: "price", precision: 0, minMove: 1 },
        title: "전략 자본",
      },
      1,
    );
    const baselineSeries = chart.addSeries(
      LineSeries,
      {
        color: BASELINE_COLOR,
        lineWidth: 1,
        lineStyle: 2, // dashed
        lastValueVisible: true,
        priceLineVisible: false,
        priceFormat: { type: "price", precision: 0, minMove: 1 },
        title: "기준선 (단순 보유)",
      },
      1,
    );
    price.applyOptions({ title: "가격" });
    priceSeriesRef.current = price;
    equitySeriesRef.current = equity;
    baselineSeriesRef.current = baselineSeries;

    try {
      const panes = chart.panes();
      if (panes.length >= 2) {
        panes[0].setHeight(minHeight * 0.62);
        panes[1].setHeight(minHeight * 0.38);
      }
    } catch {
      /* pane API 변경 시 무시 */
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
        /* ignore */
      }
      chart.remove();
      chartRef.current = null;
      priceSeriesRef.current = null;
      equitySeriesRef.current = null;
      baselineSeriesRef.current = null;
      markersRef.current = null;
    };
  }, [minHeight]);

  // 가격 데이터 → pane 0 (setData 후 fitContent로 좌측 빈 공간 제거)
  useEffect(() => {
    const price = priceSeriesRef.current;
    if (!price) return;
    const data: LineData[] = priceLine.map((p) => ({
      time: p.time as Time,
      value: p.value,
    }));
    price.setData(data);
    chartRef.current?.timeScale().fitContent();
  }, [priceLine]);

  // 자본 곡선 → pane 1 (전략 + 기준선 함께)
  useEffect(() => {
    const equity = equitySeriesRef.current;
    const baseline = baselineSeriesRef.current;
    if (!equity || !baseline) return;
    equity.setData(equityCurve.map(([t, v]) => ({ time: t as Time, value: v })));
    baseline.setData(baselineCurve.map(([t, v]) => ({ time: t as Time, value: v })));
    chartRef.current?.timeScale().fitContent();
  }, [equityCurve, baselineCurve]);

  // BUY/SELL 마커 → 가격 시리즈
  useEffect(() => {
    const price = priceSeriesRef.current;
    if (!price) return;
    if (!trades || trades.length === 0) {
      tradeByMarkerId.current.clear();
      if (markersRef.current) markersRef.current.setMarkers([]);
      return;
    }
    const priceDates = new Set(priceLine.map((p) => p.time));
    const sorted = [...trades].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.side === b.side ? 0 : a.side === "BUY" ? -1 : 1),
    );
    tradeByMarkerId.current.clear();
    let lastBuyPrice: number | null = null;
    const markers: (SeriesMarker<Time> & { id: string })[] = [];
    sorted.forEach((t, idx) => {
      if (!priceDates.has(t.date)) return;
      const id = `bt-trade-${idx}-${t.date}-${t.side}`;
      if (t.side === "BUY") {
        lastBuyPrice = t.price;
        tradeByMarkerId.current.set(id, { trade: t, pl: null });
        markers.push({
          id,
          time: t.date as Time,
          position: "belowBar",
          color: POSITIVE,
          shape: "arrowUp",
          text: "매수",
          size: 2,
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
          text: "매도",
          size: 2,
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
  }, [trades, priceLine]);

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

  return (
    <div className="strategy-chart-pane">
      <div className="lwc-line-legend strategy-chart-legend">
        <span className="lwc-legend-item">
          <span className="lwc-legend-dot" style={{ background: PRICE_COLOR }} />
          <strong>위: 가격</strong>
        </span>
        <span className="lwc-legend-item">
          <span className="lwc-legend-dot" style={{ background: STRATEGY_COLOR }} />
          <strong>아래(실선): 전략 자본</strong>
        </span>
        <span className="lwc-legend-item">
          <span
            className="lwc-legend-dot"
            style={{ background: BASELINE_COLOR, opacity: 0.7 }}
          />
          <span className="dim">아래(점선): 기준선 (단순 매수·보유)</span>
        </span>
        {trades.length > 0 && (
          <>
            <span className="lwc-legend-item">
              <span className="lwc-marker-arrow" style={{ color: POSITIVE }}>▲</span>
              매수
            </span>
            <span className="lwc-legend-item">
              <span className="lwc-marker-arrow" style={{ color: NEGATIVE }}>▼</span>
              매도 (수익=녹·손실=빨강)
            </span>
          </>
        )}
      </div>
      <div className="lwc-line-canvas-wrap">
        <div
          ref={containerRef}
          className="lwc-line-canvas"
          style={{ minHeight }}
        />
        {hover && <MarkerTooltip hover={hover} currency={currency} />}
      </div>
    </div>
  );
}

function MarkerTooltip({
  hover,
  currency,
}: {
  hover: { trade: Trade; pl: number | null; x: number; y: number };
  currency: "KRW" | "USD";
}) {
  const { trade, pl } = hover;
  const isBuy = trade.side === "BUY";
  const unit = currency === "USD" ? "USD" : "KRW";
  const qtyUnit = currency === "USD" ? "주" : "주"; // 동일 — 다국어는 추후
  const sign = pl != null ? (pl >= 0 ? "+" : "−") : "";
  const plText = pl != null ? `${sign}${Math.abs(pl).toFixed(2)}%` : null;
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
          <span className="num">{trade.quantity.toLocaleString("en-US")}{qtyUnit}</span>
        </div>
        <div>
          <span className="dim">체결가</span>{" "}
          <span className="num">{fmtMoney(trade.price, currency)} {unit}</span>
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
          수수료 {fmtMoney(trade.commission, currency)} · 세금 {fmtMoney(trade.tax, currency)}
        </div>
      </div>
    </div>
  );
}
