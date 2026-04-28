/**
 * 종합 대시보드의 기본 7개 위젯 (W0~W6) — server component.
 *
 * 본 모듈은 위젯 컴포넌트만 노출하고, 레이아웃은 페이지가 결정.
 * `/` (종합 대시보드)와 `/my` (나만의 대시보드)가 모두 사용.
 *
 * 데이터는 시연용 정적 fixture (실제 라이브는 검색바 → /api/answer/stream).
 * 후속에서 server-side 시연 데이터를 OHLCV snapshot에서 동적 생성하도록 확장 가능.
 *
 * W2 만 1W/1M/3M 토글 상태를 가지므로 client component (./w2-heatmap.tsx)로 분리.
 */

import { W2SectorHeatmap } from "./w2-heatmap";
import { W0Findings } from "./w0-findings";
import { MarketIndexLwc } from "./market-index-lwc";
import { ExpandableChart } from "@/app/components/charts/expandable-chart";

export type WidgetId =
  | "W0"
  | "W1"
  | "W2"
  | "W3"
  | "W4"
  | "W5"
  | "W6";

export const WIDGET_REGISTRY: Record<
  WidgetId,
  { label: string; description: string; render: () => React.ReactNode }
> = {
  W0: {
    label: "W0 · 오늘의 발견",
    description: "AI가 매일 새벽 큐레이션하는 이상치·구조·전략 발견 3건",
    render: () => <W0Findings />,
  },
  W1: {
    label: "W1 · 시장 지수",
    description: "KOSPI/KOSDAQ 일별 등락 — 3M",
    render: () => <W1MarketIndex />,
  },
  W2: {
    label: "W2 · 종목 히트맵",
    description: "선정 50종목 등락률 정렬 (1W/1M/3M)",
    render: () => <W2SectorHeatmap />,
  },
  W3: {
    label: "W3 · 워치리스트",
    description: "사용자 즐겨찾기 종목 시세",
    render: () => <W3Watchlist />,
  },
  W4: {
    label: "W4 · 변동성·모멘텀",
    description: "50종목 변동성-모멘텀 산포도",
    render: () => <W4VolMomentumScatter />,
  },
  W5: {
    label: "W5 · 전략 5축 톱3",
    description: "백테스트 전략 5축 (수익·위험·위험조정·꾸준함·회전율)",
    render: () => <W5StrategyRadar />,
  },
  W6: {
    label: "W6 · 드로우다운 모니터",
    description: "MDD ≤ −15% 종목 추적",
    render: () => <W6DrawdownMonitor />,
  },
};

// ── W0: w0-findings.tsx (client) ─────────────────────

// ── W1 ────────────────────────────────────────────────
function W1MarketIndex() {
  return (
    <article className="card card-with-chart">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W1</span>시장 지수
        </div>
        <div className="card-meta">3M · KOSPI / KOSDAQ 지수 값 (합성)</div>
      </div>
      <ExpandableChart title="W1 · 시장 지수" meta="KOSPI / KOSDAQ — 3M 지수 값">
        <MarketIndexLwc period="3M" minHeight={260} />
      </ExpandableChart>
    </article>
  );
}

// ── W3 ────────────────────────────────────────────────
function W3Watchlist() {
  const rows = [
    { name: "삼성전자", ticker: "005930", price: "78,500", change: "+1.4%", tone: "pos" },
    { name: "SK하이닉스", ticker: "000660", price: "142,300", change: "+2.8%", tone: "pos" },
    { name: "NAVER", ticker: "035420", price: "192,000", change: "−0.6%", tone: "neg" },
  ];
  return (
    <article className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W3</span>워치리스트
        </div>
        <div className="card-meta">{rows.length} 종목 · 현재가 (KRW)</div>
      </div>
      <div className="w3-list">
        {rows.map((r) => (
          <div className="stock-row" key={r.ticker}>
            <div className="name">
              {r.name}
              <span className="ticker">{r.ticker}</span>
            </div>
            <div className="price num">{r.price}</div>
            <div className={`change num ${r.tone}`}>{r.change}</div>
          </div>
        ))}
      </div>
    </article>
  );
}

// ── W4 ────────────────────────────────────────────────
function W4VolMomentumScatter() {
  // I-7: 축 단위 + 기간 + 사분면 라벨
  return (
    <article className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W4</span>변동성 · 모멘텀
        </div>
        <div className="card-meta">50종목 · 변동성=30D 일간 σ · 모멘텀=60D 누적</div>
      </div>
      <svg className="w4-chart" viewBox="0 0 540 220">
        {/* 축 */}
        <line x1="40" y1="20" x2="40" y2="180" stroke="rgba(15,17,23,0.18)" strokeWidth="1" />
        <line x1="40" y1="180" x2="510" y2="180" stroke="rgba(15,17,23,0.18)" strokeWidth="1" />
        {/* 사분면 가이드 */}
        <line x1="40" y1="100" x2="510" y2="100" stroke="rgba(15,17,23,0.06)" strokeWidth="1" strokeDasharray="2,3" />
        <line x1="270" y1="20" x2="270" y2="180" stroke="rgba(15,17,23,0.06)" strokeWidth="1" strokeDasharray="2,3" />
        {/* x축 tick */}
        <g className="axis-tick" fill="rgba(15,17,23,0.55)">
          <text x="40" y="195" textAnchor="start">0%</text>
          <text x="155" y="195" textAnchor="middle">1.5%</text>
          <text x="270" y="195" textAnchor="middle">3%</text>
          <text x="385" y="195" textAnchor="middle">4.5%</text>
          <text x="510" y="195" textAnchor="end">6%</text>
          <text x="510" y="212" textAnchor="end" className="axis-name">변동성 (일간 σ) →</text>
        </g>
        {/* y축 tick */}
        <g className="axis-tick" fill="rgba(15,17,23,0.55)">
          <text x="36" y="22" textAnchor="end">+30%</text>
          <text x="36" y="62" textAnchor="end">+15%</text>
          <text x="36" y="103" textAnchor="end">0%</text>
          <text x="36" y="143" textAnchor="end">−15%</text>
          <text x="36" y="182" textAnchor="end">−30%</text>
          <text x="40" y="14" textAnchor="start" className="axis-name">↑ 모멘텀 (60D)</text>
        </g>
        {/* 점들 */}
        <g fill="#1E9E5E" fillOpacity="0.78" stroke="#FFFFFF" strokeWidth="0.6">
          <circle cx="120" cy="60" r="5" />
          <circle cx="180" cy="48" r="4" />
          <circle cx="220" cy="72" r="6" />
          <circle cx="160" cy="90" r="3.5" />
          <circle cx="280" cy="55" r="5" />
          <circle cx="100" cy="80" r="3.5" />
          <circle cx="140" cy="70" r="4" />
          <circle cx="190" cy="78" r="5" />
        </g>
        <g fill="#5C606A" fillOpacity="0.65" stroke="#FFFFFF" strokeWidth="0.6">
          <circle cx="200" cy="105" r="4" />
          <circle cx="240" cy="100" r="5" />
          <circle cx="260" cy="92" r="4" />
          <circle cx="300" cy="108" r="4" />
        </g>
        <g fill="#D33A3A" fillOpacity="0.78" stroke="#FFFFFF" strokeWidth="0.6">
          <circle cx="270" cy="115" r="4" />
          <circle cx="320" cy="130" r="6" />
          <circle cx="350" cy="140" r="5" />
          <circle cx="380" cy="150" r="4" />
          <circle cx="410" cy="160" r="3.5" />
          <circle cx="340" cy="120" r="3.5" />
          <circle cx="370" cy="135" r="3" />
        </g>
        <circle cx="180" cy="48" r="7" fill="none" stroke="#4F58B8" strokeWidth="1.5" />
        <text x="190" y="42" className="axis-label" style={{ fill: "#4F58B8" }}>
          삼성전자
        </text>
        <circle cx="450" cy="172" r="5" fill="#D33A3A" fillOpacity="0.8" />
        <circle cx="450" cy="172" r="9" fill="none" stroke="#B8761A" strokeWidth="1.5" />
        <text x="460" y="172" className="annot-label">
          건설 −2.9σ
        </text>
      </svg>
    </article>
  );
}

// ── W5 ────────────────────────────────────────────────
function W5StrategyRadar() {
  // I-7: 만점 기준 안내 추가
  return (
    <article className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W5</span>전략 5축 톱3
        </div>
        <div className="card-meta">1Y · percentile rank (외곽=상위 100%)</div>
      </div>
      <svg className="w5-chart" viewBox="0 0 280 180">
        <g transform="translate(140, 90)">
          <g stroke="rgba(15,17,23,0.07)" strokeWidth="1" fill="none">
            <polygon points="0,-72 68,-22 42,58 -42,58 -68,-22" />
            <polygon points="0,-54 51,-17 32,44 -32,44 -51,-17" />
            <polygon points="0,-36 34,-11 21,29 -21,29 -34,-11" />
            <polygon points="0,-18 17,-6 11,15 -11,15 -17,-6" />
          </g>
          <g stroke="rgba(15,17,23,0.12)" strokeWidth="1">
            <line x1="0" y1="0" x2="0" y2="-72" />
            <line x1="0" y1="0" x2="68" y2="-22" />
            <line x1="0" y1="0" x2="42" y2="58" />
            <line x1="0" y1="0" x2="-42" y2="58" />
            <line x1="0" y1="0" x2="-68" y2="-22" />
          </g>
          <polygon
            points="0,-65 48,-15 32,44 -20,28 -42,-13"
            fill="#1E9E5E"
            fillOpacity="0.10"
            stroke="#1E9E5E"
            strokeWidth="1.4"
          />
          <polygon
            points="0,-45 27,-9 20,27 -25,34 -34,-11"
            fill="#4F58B8"
            fillOpacity="0.10"
            stroke="#4F58B8"
            strokeWidth="1.4"
          />
          <polygon
            points="0,-36 21,-7 25,34 -31,43 -34,-11"
            fill="#B8761A"
            fillOpacity="0.10"
            stroke="#B8761A"
            strokeWidth="1.4"
          />
          <text x="0" y="-80" textAnchor="middle" className="axis-label">수익성</text>
          <text x="76" y="-20" textAnchor="start" className="axis-label">위험관리</text>
          <text x="48" y="70" textAnchor="middle" className="axis-label">위험조정</text>
          <text x="-48" y="70" textAnchor="middle" className="axis-label">꾸준함</text>
          <text x="-76" y="-20" textAnchor="end" className="axis-label">회전율</text>
        </g>
      </svg>
      <div className="radar-legend">
        <div className="item">
          <span className="swatch" style={{ background: "#1E9E5E" }}></span>
          <span className="name">모멘텀60D</span>
          <span className="meta">샤프 1.42</span>
        </div>
        <div className="item">
          <span className="swatch" style={{ background: "#4F58B8" }}></span>
          <span className="name">RSI 역추세</span>
          <span className="meta">샤프 1.08</span>
        </div>
        <div className="item">
          <span className="swatch" style={{ background: "#B8761A" }}></span>
          <span className="name">저변동성</span>
          <span className="meta">샤프 0.94</span>
        </div>
      </div>
    </article>
  );
}

// ── W6 ────────────────────────────────────────────────
function W6DrawdownMonitor() {
  // I-7: 단위 명시
  const rows = [
    { name: "건설업종 ETF", ticker: "228810", mdd: "−24.3%", warn: false },
    { name: "현대건설", ticker: "000720", mdd: "−21.8%", warn: false },
    { name: "DGB금융", ticker: "139130", mdd: "−17.5%", warn: true },
    { name: "하나금융", ticker: "086790", mdd: "−16.2%", warn: true },
  ];
  return (
    <article className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W6</span>드로우다운 모니터
        </div>
        <div className="card-meta">3M peak→trough · MDD ≤ −15%</div>
      </div>
      <div className="w6-list-wrap">
        <div className="w6-list">
          {rows.map((r) => (
            <div className={`dd-row${r.warn ? " warn" : ""}`} key={r.ticker}>
              <span className="bar"></span>
              <div className="name">
                {r.name}
                <span className="ticker">{r.ticker}</span>
              </div>
              <div className="mdd num">{r.mdd}</div>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}
