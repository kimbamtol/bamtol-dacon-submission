"use client";

/**
 * ChartClient — Phase 2~3.
 *
 * lightweight-charts v5 기반 캔들 + 거래량 + 시간프레임 토글 + 보조지표 토글.
 *
 * 정책:
 *  - 모든 chart 코드는 client-only. SSR 금지(window/ResizeObserver 의존).
 *  - 부모는 `next/dynamic({ ssr: false })`로 마운트.
 *  - 컨테이너 사이즈가 0인 첫 렌더에서도 깨지지 않도록 ResizeObserver로 동적 리사이즈.
 *  - 데이터 출처(fixture vs db) 표기 + TradingView 라이브러리 출처 footer.
 *
 * 보조지표 (Phase 3):
 *  - INDICATOR_REGISTRY 기반. overlay(MA20/MA60/BBAND)는 메인 pane,
 *    subpane(RSI/MACD/STOCH)은 별도 pane.
 *  - 활성 indicator 목록은 localStorage("stock-indicators")로 영속.
 *  - 토글 시 syncIndicators(bars)가 series 마운트/해제 + pane 정리.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import {
  INDICATOR_IDS,
  INDICATOR_REGISTRY,
  type IndicatorId,
} from "@/lib/indicators/registry";
import type { Currency } from "@/lib/data/stock-meta";

type Interval = "5m" | "30m" | "1h" | "1D" | "1W" | "1MO";

const TIMEFRAMES: { id: Interval; label: string }[] = [
  { id: "5m", label: "5분" },
  { id: "30m", label: "30분" },
  { id: "1h", label: "1시간" },
  { id: "1D", label: "일" },
  { id: "1W", label: "주" },
  { id: "1MO", label: "월" },
];

type ApiBar = {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type ApiResponse = {
  code: string;
  name: string;
  interval: Interval;
  source: "db" | "fixture";
  bars: ApiBar[];
  count: number;
  fetched_at: string;
};

type LoadState =
  | { kind: "idle" }
  | { kind: "loading"; interval: Interval }
  | { kind: "ready"; data: ApiResponse }
  | { kind: "error"; message: string; interval: Interval };

const POSITIVE = "#1E9E5E";
const NEGATIVE = "#D33A3A";
const BORDER = "#dde2ec";

type Props = {
  stockCode: string;
  /** 시간프레임 (controlled) — 부모가 보유. */
  interval: Interval;
  onIntervalChange: (next: Interval) => void;
  /** 활성 보조지표 (controlled). */
  activeIds: IndicatorId[];
  onActiveIdsChange: (next: IndicatorId[]) => void;
  /** 종목 native 통화 (USD/KRW). */
  nativeCurrency: Currency;
  /** 사용자 선택 표시 통화. native ≠ display 일 때 OHLC × fxRate. */
  displayCurrency: Currency;
  /** USD/KRW 환율. */
  fxRate: number;
};

export function ChartClient({
  stockCode,
  interval,
  onIntervalChange,
  activeIds,
  onActiveIdsChange,
  nativeCurrency,
  displayCurrency,
  fxRate,
}: Props) {
  const [state, setState] = useState<LoadState>({ kind: "idle" });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  // 마운트된 indicator series — 토글 해제 시 일괄 제거.
  const mountedRef = useRef<Map<IndicatorId, ISeriesApi<SeriesType>[]>>(
    new Map(),
  );
  // 차트가 만든 subpane 인덱스 목록 (1,2,3,…) — 비울 때 removePane.
  const subpaneIdxRef = useRef<number[]>([]);
  // 최근 데이터 — indicator 토글 시 재계산용.
  const lastBarsRef = useRef<ApiBar[]>([]);
  // (code, interval) → 마지막 응답 캐시. 같은 인터벌 재요청 시 즉시 사용 + 백그라운드 refresh.
  const cacheRef = useRef<Map<string, ApiResponse>>(new Map());

  // 차트 init (마운트 1회)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: "#ffffff" },
        textColor: "#1a1d24",
        fontFamily:
          'Pretendard, Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#f1f3f7" },
        horzLines: { color: "#f1f3f7" },
      },
      rightPriceScale: { borderColor: BORDER },
      timeScale: { borderColor: BORDER, rightOffset: 4, timeVisible: true },
      crosshair: { mode: 1 },
    });

    const candle = chart.addSeries(CandlestickSeries, {
      upColor: POSITIVE,
      downColor: NEGATIVE,
      borderUpColor: POSITIVE,
      borderDownColor: NEGATIVE,
      wickUpColor: POSITIVE,
      wickDownColor: NEGATIVE,
      priceFormat: { type: "price", precision: 0, minMove: 1 },
    });
    candle.priceScale().applyOptions({
      scaleMargins: { top: 0.06, bottom: 0.28 },
    });

    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
      color: "#94a3b8",
    });
    chart
      .priceScale("vol")
      .applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });

    chartRef.current = chart;
    candleRef.current = candle;
    volumeRef.current = volume;

    const ro = new ResizeObserver(() => {
      if (chartRef.current && el.clientWidth > 0 && el.clientHeight > 0) {
        chartRef.current.resize(el.clientWidth, el.clientHeight);
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volumeRef.current = null;
      mountedRef.current.clear();
      subpaneIdxRef.current = [];
    };
  }, []);

  /** native ≠ display 일 때 OHLC × multiplier. KRW 표시 자산은 항상 1. */
  function priceMultiplier(): number {
    if (nativeCurrency === displayCurrency) return 1;
    if (nativeCurrency === "USD" && displayCurrency === "KRW") return fxRate;
    if (nativeCurrency === "KRW" && displayCurrency === "USD") return fxRate ? 1 / fxRate : 1;
    return 1;
  }

  function convertBars(bars: ApiBar[]): ApiBar[] {
    const m = priceMultiplier();
    if (m === 1) return bars;
    return bars.map((b) => ({
      ...b,
      open: b.open * m,
      high: b.high * m,
      low: b.low * m,
      close: b.close * m,
    }));
  }

  function applyCandleVolume(bars: ApiBar[]) {
    const candle = candleRef.current;
    const volume = volumeRef.current;
    const chart = chartRef.current;
    if (!candle || !volume || !chart) return;

    const candleData: CandlestickData[] = bars.map((b) => ({
      time: b.time as Time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }));
    const volData: HistogramData[] = bars.map((b) => ({
      time: b.time as Time,
      value: b.volume,
      color: b.close >= b.open ? "#bfe6cf" : "#f1c2c2",
    }));
    candle.setData(candleData);
    volume.setData(volData);
  }

  // 활성 indicator + bars → 차트 series 동기화. bars 또는 activeIds 변경 시 호출.
  const syncIndicators = useCallback((bars: ApiBar[], ids: IndicatorId[]) => {
    const chart = chartRef.current;
    if (!chart) return;

    // 1) 기존 series 제거
    for (const seriesList of mountedRef.current.values()) {
      for (const s of seriesList) {
        try {
          chart.removeSeries(s);
        } catch {
          // chart 가 이미 disposed 됐을 수 있음 — 무시.
        }
      }
    }
    mountedRef.current.clear();

    // 2) 비어 버린 subpane 정리. removePane은 인덱스 변동을 일으키므로
    //    역순으로 제거.
    for (const idx of [...subpaneIdxRef.current].sort((a, b) => b - a)) {
      try {
        chart.removePane(idx);
      } catch {
        // 이미 사라진 경우 무시.
      }
    }
    subpaneIdxRef.current = [];

    if (bars.length === 0 || ids.length === 0) return;

    // 3) 활성 indicator를 registry 순서대로 정렬 (재현 가능)
    const sorted: IndicatorId[] = INDICATOR_IDS.filter((id) => ids.includes(id));
    let nextSubpane = 1;

    for (const id of sorted) {
      const spec = INDICATOR_REGISTRY[id];
      const computed = spec.compute(
        bars.map((b) => ({ open: b.open, high: b.high, low: b.low, close: b.close })),
      );
      const paneIndex: number = spec.scope === "subpane" ? nextSubpane : 0;
      if (spec.scope === "subpane") {
        subpaneIdxRef.current.push(nextSubpane);
        nextSubpane++;
      }

      const seriesForThis: ISeriesApi<SeriesType>[] = [];

      for (const line of spec.lines) {
        const data: LineData[] | HistogramData[] = bars
          .map((b, i) => {
            const point = computed[i];
            if (!point || point[line.key] == null) return null;
            return { time: b.time as Time, value: point[line.key] };
          })
          .filter((x): x is LineData => x !== null);

        if (line.kind === "histogram") {
          const s = chart.addSeries(
            HistogramSeries,
            {
              color: line.color,
              priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
            },
            paneIndex,
          );
          s.setData(data as HistogramData[]);
          seriesForThis.push(s);
        } else {
          const s = chart.addSeries(
            LineSeries,
            {
              color: line.color,
              lineWidth: (line.width ?? 1.2) as 1 | 2 | 3 | 4,
              priceLineVisible: false,
              lastValueVisible: spec.scope === "subpane",
              crosshairMarkerVisible: true,
              priceFormat:
                spec.scope === "overlay"
                  ? { type: "price", precision: 0, minMove: 1 }
                  : { type: "price", precision: 2, minMove: 0.01 },
            },
            paneIndex,
          );
          s.setData(data as LineData[]);
          seriesForThis.push(s);
        }
      }

      mountedRef.current.set(id, seriesForThis);
    }
  }, []);

  // 항상 최신 activeIds를 보는 ref — fetch effect의 의존에서 분리.
  // 렌더 단계에서 직접 갱신해 commit 직후 fetch resolver가 passive effect flush 전에
  // ref를 읽어도 stale 값을 보지 않도록 한다 (Codex 1R Item 2).
  const activeIdsRef = useRef<IndicatorId[]>(activeIds);
  activeIdsRef.current = activeIds;

  // 데이터 fetch (code/interval 변경 시만 — activeIds 변경은 별도 effect에서)
  // 캐시 hit 시 즉시 그리고 SWR 패턴으로 백그라운드 refresh.
  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    const cacheKey = `${stockCode}:${interval}`;
    const cached = cacheRef.current.get(cacheKey);

    if (cached) {
      const conv = convertBars(cached.bars);
      lastBarsRef.current = cached.bars;
      applyCandleVolume(conv);
      syncIndicators(conv, activeIdsRef.current);
      chartRef.current?.timeScale().fitContent();
      setState({ kind: "ready", data: cached });
    } else {
      setState({ kind: "loading", interval });
    }

    fetch(`/api/stock/${stockCode}/ohlcv?interval=${interval}`, {
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as ApiResponse;
      })
      .then((data) => {
        if (aborted) return;
        cacheRef.current.set(cacheKey, data);
        lastBarsRef.current = data.bars;
        const conv = convertBars(data.bars);
        applyCandleVolume(conv);
        syncIndicators(conv, activeIdsRef.current);
        // 첫 로드 시에만 fitContent — 백그라운드 refresh는 사용자 줌 보존.
        if (!cached) chartRef.current?.timeScale().fitContent();
        setState({ kind: "ready", data });
      })
      .catch((e: unknown) => {
        if (aborted) return;
        if (e instanceof DOMException && e.name === "AbortError") return;
        // 캐시가 있으면 그대로 두고 에러는 무시 (SWR 의미)
        if (cached) return;
        setState({
          kind: "error",
          message: e instanceof Error ? e.message : String(e),
          interval,
        });
      });

    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [stockCode, interval, syncIndicators]);

  // 활성 indicator 변경 시 — 데이터는 그대로, series만 재마운트.
  // (fetch는 일으키지 않으며 fitContent도 호출하지 않아 사용자 줌 보존.)
  useEffect(() => {
    if (lastBarsRef.current.length > 0 && chartRef.current) {
      syncIndicators(convertBars(lastBarsRef.current), activeIds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIds, syncIndicators]);

  // 표시 통화 변경 시 — bars 재변환 + candle/indicator 재적용 + priceFormat 갱신.
  useEffect(() => {
    if (lastBarsRef.current.length === 0 || !chartRef.current) return;
    const conv = convertBars(lastBarsRef.current);
    applyCandleVolume(conv);
    syncIndicators(conv, activeIdsRef.current);
    // candlestick precision: KRW = 정수, USD = 2자리
    candleRef.current?.applyOptions({
      priceFormat:
        displayCurrency === "KRW"
          ? { type: "price", precision: 0, minMove: 1 }
          : { type: "price", precision: 2, minMove: 0.01 },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayCurrency, fxRate]);

  function toggleIndicator(id: IndicatorId) {
    onActiveIdsChange(
      activeIds.includes(id) ? activeIds.filter((x) => x !== id) : [...activeIds, id],
    );
  }

  const meta = useMemo(() => {
    if (state.kind === "ready") {
      const last = state.data.bars[state.data.bars.length - 1];
      const m = priceMultiplier();
      return {
        source: state.data.source,
        count: state.data.count,
        last: last
          ? {
              time:
                typeof last.time === "string" ? last.time : isoFromUnix(last.time),
              close: last.close * m,
            }
          : null,
      };
    }
    return null;
    // priceMultiplier는 displayCurrency/fxRate에 의존
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, displayCurrency, fxRate]);

  const overlays = INDICATOR_IDS.filter((id) => INDICATOR_REGISTRY[id].scope === "overlay");
  const subpanes = INDICATOR_IDS.filter((id) => INDICATOR_REGISTRY[id].scope === "subpane");

  return (
    <div className="chart-card">
      <div className="chart-toolbar">
        <div className="tf-group" role="tablist" aria-label="시간프레임">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.id}
              type="button"
              role="tab"
              aria-selected={interval === tf.id}
              className={`tf-btn ${interval === tf.id ? "is-active" : ""}`}
              onClick={() => onIntervalChange(tf.id)}
            >
              {tf.label}
            </button>
          ))}
        </div>
        <div className="chart-state">
          {state.kind === "loading" && <span className="tag muted">로딩…</span>}
          {state.kind === "error" && (
            <span className="tag tag-warn" title={state.message}>
              불러오기 실패
            </span>
          )}
          {meta && (
            <>
              <span
                className={`tag ${meta.source === "db" ? "tag-db" : "tag-fixture"}`}
                title={
                  meta.source === "db"
                    ? "StockNote DB(stock_prices) — KIS 1년치 적재"
                    : "대체 산출 데이터 — 데이터 수집 단계 미적재 인터벌 폴백"
                }
              >
                {meta.source === "db" ? "DB" : "fixture"} · {meta.count}봉
              </span>
              {meta.last && (
                <span className="muted">
                  최근 {meta.last.time} · 종가{" "}
                  {displayCurrency === "KRW"
                    ? `${meta.last.close.toLocaleString("ko-KR", { maximumFractionDigits: 0 })}원`
                    : `$${meta.last.close.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="indicator-toolbar">
        <span className="ind-group-label">오버레이</span>
        {overlays.map((id) => (
          <IndicatorButton
            key={id}
            id={id}
            active={activeIds.includes(id)}
            onClick={() => toggleIndicator(id)}
          />
        ))}
        <span className="ind-divider" aria-hidden />
        <span className="ind-group-label">서브패널</span>
        {subpanes.map((id) => (
          <IndicatorButton
            key={id}
            id={id}
            active={activeIds.includes(id)}
            onClick={() => toggleIndicator(id)}
          />
        ))}
        {activeIds.length > 0 && (
          <button
            type="button"
            className="ind-clear"
            onClick={() => onActiveIdsChange([])}
            title="모든 보조지표 해제"
          >
            전체 해제
          </button>
        )}
      </div>

      <div ref={containerRef} className="chart-canvas">
        {state.kind === "ready" && state.data.bars.length === 0 && (
          <div className="chart-empty">
            <div className="chart-empty-title">데이터가 없습니다</div>
            <div className="chart-empty-sub">
              {interval} 인터벌은 데이터 수집 단계에 미포함이거나 대체 산출 데이터에도 폴백
              불가합니다. 다른 시간프레임을 선택해 보세요.
            </div>
          </div>
        )}
        {state.kind === "error" && (
          <div className="chart-empty">
            <div className="chart-empty-title">차트 로드 실패</div>
            <div className="chart-empty-sub">{state.message}</div>
          </div>
        )}
      </div>

      <div className="chart-footer">
        <span>
          차트 라이브러리:{" "}
          <a
            href="https://www.tradingview.com/lightweight-charts/"
            target="_blank"
            rel="noreferrer"
          >
            TradingView Lightweight Charts™
          </a>
        </span>
        <span>·</span>
        <span>
          데이터: KIS Open API → StockNote DB. 미적재 인터벌은 대체 산출 데이터로 표시.
        </span>
      </div>
    </div>
  );
}

function IndicatorButton({
  id,
  active,
  onClick,
}: {
  id: IndicatorId;
  active: boolean;
  onClick: () => void;
}) {
  const spec = INDICATOR_REGISTRY[id];
  const swatch = spec.lines[0]?.color ?? "#94a3b8";
  return (
    <button
      type="button"
      className={`ind-btn ${active ? "is-active" : ""}`}
      onClick={onClick}
      aria-pressed={active}
      title={spec.label}
    >
      <span className="ind-swatch" style={{ background: swatch }} aria-hidden />
      {id}
    </button>
  );
}

function isoFromUnix(unix: number): string {
  const d = new Date(unix * 1000);
  return d.toISOString().slice(0, 16).replace("T", " ");
}
