"use client";

/**
 * W2 종목 히트맵 — 1W/1M/3M 토글 기능화 (I-7 잔여).
 *
 * 시연용 정적 fixture를 기간별 3세트로 분리. 토글 클릭 시 useState로 전환.
 * 각 세트는 선정 50종목의 등락률 정렬, 색 toner는 ±3% 7단계.
 */

import Link from "next/link";
import { useState } from "react";

type HeatmapTone = "sp" | "p" | "wp" | "wn" | "n" | "sn";
type HeatmapRow = {
  sector: string;
  ticker: string;
  name: string;
  ret: string;
  tone: HeatmapTone;
};
type Period = "1W" | "1M" | "3M";

function toneFor(retPct: number): HeatmapTone {
  if (retPct >= 4) return "sp";
  if (retPct >= 1) return "p";
  if (retPct >= 0) return "wp";
  if (retPct >= -1) return "wn";
  if (retPct >= -3) return "n";
  return "sn";
}

function fmt(n: number): string {
  const s = n >= 0 ? "+" : "−";
  return `${s}${Math.abs(n).toFixed(1)}%`;
}

const BASE: Array<Omit<HeatmapRow, "ret" | "tone"> & { r1w: number; r1m: number; r3m: number }> = [
  { sector: "반도체", ticker: "042700", name: "한미반도체", r1w: 5.2, r1m: 12.4, r3m: 28.1 },
  { sector: "2차전지", ticker: "247540", name: "에코프로비엠", r1w: 4.1, r1m: 9.8, r3m: 22.5 },
  { sector: "반도체", ticker: "000990", name: "DB하이텍", r1w: 3.8, r1m: 8.7, r3m: 19.0 },
  { sector: "2차전지", ticker: "003670", name: "포스코퓨처엠", r1w: 3.4, r1m: 7.2, r3m: 16.4 },
  { sector: "반도체", ticker: "000660", name: "SK하이닉스", r1w: 2.8, r1m: 6.9, r3m: 18.3 },
  { sector: "바이오", ticker: "068270", name: "셀트리온", r1w: 2.5, r1m: 4.5, r3m: 9.2 },
  { sector: "조선", ticker: "329180", name: "HD현대중공업", r1w: 2.3, r1m: 8.4, r3m: 21.0 },
  { sector: "반도체", ticker: "108320", name: "LX세미콘", r1w: 2.1, r1m: 5.6, r3m: 14.0 },
  { sector: "조선", ticker: "010140", name: "삼성중공업", r1w: 2.0, r1m: 6.8, r3m: 17.4 },
  { sector: "바이오", ticker: "207940", name: "삼성바이오로직스", r1w: 1.9, r1m: 5.2, r3m: 11.1 },
  { sector: "2차전지", ticker: "006400", name: "삼성SDI", r1w: 1.8, r1m: 4.2, r3m: 9.8 },
  { sector: "조선", ticker: "042660", name: "한화오션", r1w: 1.6, r1m: 7.0, r3m: 19.5 },
  { sector: "화학", ticker: "051910", name: "LG화학", r1w: 1.5, r1m: 3.8, r3m: 6.2 },
  { sector: "반도체", ticker: "005930", name: "삼성전자", r1w: 1.4, r1m: 4.8, r3m: 12.1 },
  { sector: "조선", ticker: "010620", name: "현대미포조선", r1w: 1.4, r1m: 5.4, r3m: 14.3 },
  { sector: "바이오", ticker: "000100", name: "유한양행", r1w: 1.3, r1m: 2.8, r3m: 5.2 },
  { sector: "2차전지", ticker: "096770", name: "SK이노베이션", r1w: 1.2, r1m: 3.4, r3m: 7.5 },
  { sector: "화학", ticker: "009830", name: "한화솔루션", r1w: 1.1, r1m: 2.6, r3m: 4.4 },
  { sector: "바이오", ticker: "302440", name: "SK바이오사이언스", r1w: 1.0, r1m: 3.2, r3m: 6.8 },
  { sector: "2차전지", ticker: "373220", name: "LG에너지솔루션", r1w: 0.9, r1m: 2.4, r3m: 5.6 },
  { sector: "통신", ticker: "032640", name: "LG유플러스", r1w: 0.9, r1m: 1.8, r3m: 3.5 },
  { sector: "유통", ticker: "139480", name: "이마트", r1w: 0.8, r1m: 1.4, r3m: 2.6 },
  { sector: "화학", ticker: "011170", name: "롯데케미칼", r1w: 0.8, r1m: 2.0, r3m: 3.8 },
  { sector: "통신", ticker: "017670", name: "SK텔레콤", r1w: 0.7, r1m: 1.6, r3m: 3.0 },
  { sector: "유통", ticker: "004170", name: "신세계", r1w: 0.5, r1m: 1.2, r3m: 2.4 },
  { sector: "통신", ticker: "030200", name: "KT", r1w: 0.4, r1m: 1.0, r3m: 1.8 },
  { sector: "유통", ticker: "023530", name: "롯데쇼핑", r1w: 0.3, r1m: 0.8, r3m: 1.4 },
  { sector: "엔터", ticker: "035900", name: "JYP엔터테인먼트", r1w: 0.2, r1m: 0.6, r3m: 1.2 },
  { sector: "유통", ticker: "097950", name: "CJ제일제당", r1w: 0.2, r1m: 0.5, r3m: 1.0 },
  { sector: "엔터", ticker: "352820", name: "하이브", r1w: 0.1, r1m: -0.4, r3m: -1.5 },
  { sector: "엔터", ticker: "041510", name: "에스엠", r1w: -0.3, r1m: -1.2, r3m: -3.5 },
  { sector: "자동차", ticker: "000270", name: "기아", r1w: -0.4, r1m: -1.6, r3m: -4.2 },
  { sector: "자동차", ticker: "161390", name: "한국타이어", r1w: -0.5, r1m: -1.8, r3m: -4.8 },
  { sector: "엔터", ticker: "035420", name: "NAVER", r1w: -0.6, r1m: -2.4, r3m: -6.0 },
  { sector: "자동차", ticker: "005380", name: "현대차", r1w: -0.8, r1m: -2.6, r3m: -7.2 },
  { sector: "자동차", ticker: "018880", name: "한온시스템", r1w: -0.9, r1m: -2.8, r3m: -7.6 },
  { sector: "자동차", ticker: "012330", name: "현대모비스", r1w: -1.1, r1m: -3.2, r3m: -8.4 },
  { sector: "엔터", ticker: "035720", name: "카카오", r1w: -1.1, r1m: -3.6, r3m: -9.0 },
  { sector: "철강", ticker: "001230", name: "동국제강", r1w: -1.2, r1m: -4.0, r3m: -10.0 },
  { sector: "철강", ticker: "005490", name: "POSCO홀딩스", r1w: -1.3, r1m: -3.8, r3m: -9.5 },
  { sector: "철강", ticker: "004020", name: "현대제철", r1w: -1.5, r1m: -4.4, r3m: -11.2 },
  { sector: "금융", ticker: "105560", name: "KB금융", r1w: -1.8, r1m: -4.8, r3m: -12.0 },
  { sector: "금융", ticker: "055550", name: "신한지주", r1w: -2.0, r1m: -5.2, r3m: -12.8 },
  { sector: "건설", ticker: "028050", name: "삼성E&A", r1w: -2.1, r1m: -5.6, r3m: -14.0 },
  { sector: "금융", ticker: "316140", name: "우리금융", r1w: -2.4, r1m: -6.0, r3m: -14.8 },
  { sector: "건설", ticker: "047040", name: "대우건설", r1w: -2.5, r1m: -6.4, r3m: -15.6 },
  { sector: "건설", ticker: "006360", name: "GS건설", r1w: -3.2, r1m: -7.4, r3m: -17.2 },
  { sector: "금융", ticker: "086790", name: "하나금융", r1w: -3.8, r1m: -8.2, r3m: -18.5 },
  { sector: "금융", ticker: "139130", name: "DGB금융", r1w: -4.2, r1m: -9.0, r3m: -20.4 },
  { sector: "건설", ticker: "000720", name: "현대건설", r1w: -5.5, r1m: -11.8, r3m: -24.6 },
];

function rowsFor(p: Period): HeatmapRow[] {
  const key: keyof (typeof BASE)[number] = p === "1W" ? "r1w" : p === "1M" ? "r1m" : "r3m";
  return BASE.map((b) => {
    const r = b[key] as number;
    return {
      sector: b.sector,
      ticker: b.ticker,
      name: b.name,
      ret: fmt(r),
      tone: toneFor(r),
    };
  }).sort((a, b) => parseFloat(b.ret.replace("−", "-")) - parseFloat(a.ret.replace("−", "-")));
}

export function W2SectorHeatmap() {
  const [period, setPeriod] = useState<Period>("1W");
  const rows = rowsFor(period);
  const up = rows.filter((r) => !r.ret.startsWith("−")).length;
  const down = rows.length - up;

  return (
    <article className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W2</span>종목 히트맵
        </div>
        <div className="w2-toggle" role="tablist" aria-label="기간 선택">
          {(["1W", "1M", "3M"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              className={`toggle-btn${period === p ? " active" : ""}`}
              onClick={() => setPeriod(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      <div className="w2-stats">
        <span>선정 50종목</span>
        <span className="sep">·</span>
        <span>
          <span className="pos">↑ {up}</span> / <span className="neg">↓ {down}</span>
        </span>
        <span className="sep">·</span>
        <span>{period} 등락률 정렬 — 셀 클릭 시 종목 상세</span>
      </div>
      <div className="w2-legend">
        <span className="dim num">색상 — 등락률</span>
        <span className="legend-cell sn">≤−3%</span>
        <span className="legend-cell n">−3~−1</span>
        <span className="legend-cell wn">−1~0</span>
        <span className="legend-cell wp">0~+1</span>
        <span className="legend-cell p">+1~+3</span>
        <span className="legend-cell sp">≥+3%</span>
      </div>
      <div className="w2-scroll">
        <div className="w2-grid-list">
          {rows.map((row) => (
            <Link
              href={`/stock/${row.ticker}`}
              className="stock-tile stock-tile-link"
              data-tone={row.tone}
              key={row.ticker}
            >
              <span className="sector">{row.sector}</span>
              <span className="ticker">{row.ticker}</span>
              <span className="name">{row.name}</span>
              <span className="ret">{row.ret}</span>
            </Link>
          ))}
        </div>
      </div>
    </article>
  );
}
