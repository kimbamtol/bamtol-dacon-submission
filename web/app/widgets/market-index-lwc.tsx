"use client";

/**
 * MarketIndexLwc — KOSPI/KOSDAQ 지수 값(close) 차트 2개 (R3-13).
 *
 * /api/market/index?period=3M 호출 → close 값 그대로 LineChart 2개로 그림.
 * 헤더에 기간 등락률(%) 보조 표시. 모달 확대는 부모(ExpandableChart)가 담당.
 */

import { useEffect, useState } from "react";
import { LineChart, type LineChartSeries } from "@/app/components/charts/line-chart";

type ApiResp = {
  period: string;
  kospi: { date: string; close: number }[];
  kosdaq: { date: string; close: number }[];
  pct: { kospi: number; kosdaq: number };
};

type Props = {
  period?: "1M" | "3M" | "1Y";
  /** 한 차트당 minHeight (지수 두 개라 부모 카드는 약 2배 높이를 확보). */
  minHeight?: number;
};

const KOSPI_COLOR = "#1E9E5E";
const KOSDAQ_COLOR = "#4F58B8";

export function MarketIndexLwc({ period = "3M", minHeight = 200 }: Props) {
  const [data, setData] = useState<ApiResp | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    fetch(`/api/market/index?period=${period}`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as ApiResp;
      })
      .then((d) => {
        if (!aborted) setData(d);
      })
      .catch((e: unknown) => {
        if (aborted) return;
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [period]);

  if (error) {
    return (
      <div className="muted" style={{ minHeight, padding: 12 }}>
        시장 지수 로드 실패: {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="muted" style={{ minHeight, padding: 12 }}>
        시장 지수 로드 중…
      </div>
    );
  }

  const kospiSeries: LineChartSeries[] = [
    {
      id: "KOSPI",
      label: `KOSPI · ${formatLevel(data.kospi)} (${signed(data.pct.kospi)}%)`,
      color: KOSPI_COLOR,
      data: data.kospi.map((r) => ({ time: r.date, value: r.close })),
      width: 1.6,
    },
  ];
  const kosdaqSeries: LineChartSeries[] = [
    {
      id: "KOSDAQ",
      label: `KOSDAQ · ${formatLevel(data.kosdaq)} (${signed(data.pct.kosdaq)}%)`,
      color: KOSDAQ_COLOR,
      data: data.kosdaq.map((r) => ({ time: r.date, value: r.close })),
      width: 1.5,
    },
  ];

  return (
    <div className="market-index-grid">
      <div className="market-index-pane">
        <LineChart series={kospiSeries} format="price" minHeight={minHeight} />
      </div>
      <div className="market-index-pane">
        <LineChart series={kosdaqSeries} format="price" minHeight={minHeight} />
      </div>
    </div>
  );
}

function formatLevel(rows: { close: number }[]): string {
  const last = rows[rows.length - 1]?.close;
  if (last == null) return "—";
  return last.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}

function signed(n: number): string {
  return n >= 0 ? `+${n.toFixed(1)}` : n.toFixed(1);
}
