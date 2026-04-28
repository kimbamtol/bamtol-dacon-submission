"use client";

/**
 * LineChart — 위젯 내부에 임베드하는 lightweight-charts v5 라인 차트.
 *
 * 사용처: W1 시장지수 / A1 시계열 / W6 drawdown / 기타 시계열 위젯.
 * SSR 안전: createChart는 useEffect 내부에서만 호출. ResizeObserver로 동적 리사이즈.
 *
 * Props.series:
 *   - 다중 라인. 각 라인 data는 { time, value } 배열.
 *   - time은 "YYYY-MM-DD" (일/주/월봉) 또는 UNIX seconds.
 * Props.format:
 *   - "price" 일반 KRW
 *   - "percent" % 표시 (값을 그대로 — 예: 5.2 → "5.20%")
 */

import { useEffect, useMemo, useRef } from "react";
import {
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type Time,
} from "lightweight-charts";

export type LineChartSeries = {
  id: string;
  label: string;
  color: string;
  data: { time: number | string; value: number }[];
  width?: number;
};

type Props = {
  series: LineChartSeries[];
  format?: "price" | "percent";
  /** 컨테이너 minHeight. 부모가 flex/grid면 이걸로 늘어남. */
  minHeight?: number;
  /** 가로 그리드 0% 기준선 표시 — drawdown/percent 차트에 유용. */
  zeroLine?: boolean;
};

const BORDER = "#dde2ec";

export function LineChart({
  series,
  format = "price",
  minHeight = 240,
  zeroLine = false,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<Map<string, ISeriesApi<"Line">>>(new Map());

  // 차트 init (마운트 1회)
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
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(15,17,23,0.04)" },
        horzLines: { color: "rgba(15,17,23,0.06)" },
      },
      rightPriceScale: { borderColor: BORDER },
      timeScale: { borderColor: BORDER, rightOffset: 2 },
      crosshair: { mode: 1 },
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current = chart;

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
      seriesRef.current.clear();
    };
  }, []);

  // series 변경 시 add/remove/update
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const liveIds = new Set(series.map((s) => s.id));
    // 1) 사라진 series 제거
    for (const [id, api] of Array.from(seriesRef.current.entries())) {
      if (!liveIds.has(id)) {
        try {
          chart.removeSeries(api);
        } catch {
          // ignore
        }
        seriesRef.current.delete(id);
      }
    }
    // 2) 추가/업데이트
    for (const s of series) {
      let api = seriesRef.current.get(s.id);
      if (!api) {
        api = chart.addSeries(LineSeries, {
          color: s.color,
          lineWidth: (s.width ?? 1.6) as 1 | 2 | 3 | 4,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: true,
          priceFormat:
            format === "percent"
              ? { type: "custom", formatter: (v: number) => `${v.toFixed(2)}%`, minMove: 0.01 }
              : { type: "price", precision: 0, minMove: 1 },
        });
        seriesRef.current.set(s.id, api);
      } else {
        api.applyOptions({ color: s.color, lineWidth: (s.width ?? 1.6) as 1 | 2 | 3 | 4 });
      }
      const data: LineData[] = s.data.map((d) => ({
        time: d.time as Time,
        value: d.value,
      }));
      api.setData(data);
    }
    chart.timeScale().fitContent();
  }, [series, format]);

  // zero baseline (percent 차트용)
  useEffect(() => {
    if (!zeroLine) return;
    const chart = chartRef.current;
    if (!chart) return;
    const first = seriesRef.current.values().next().value;
    if (!first) return;
    try {
      first.createPriceLine({
        price: 0,
        color: "rgba(15,17,23,0.30)",
        lineWidth: 1,
        lineStyle: 1,
        axisLabelVisible: false,
      });
    } catch {
      // already added or unsupported
    }
  }, [zeroLine, series]);

  const legend = useMemo(
    () => series.map((s) => ({ id: s.id, label: s.label, color: s.color })),
    [series],
  );

  return (
    <div className="lwc-line-card">
      <div className="lwc-line-legend">
        {legend.map((l) => (
          <span key={l.id} className="lwc-legend-item">
            <span className="lwc-legend-dot" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
      </div>
      <div
        ref={containerRef}
        className="lwc-line-canvas"
        style={{ minHeight }}
      />
    </div>
  );
}
