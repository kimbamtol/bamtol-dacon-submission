/**
 * /market — 시장 개요 (피벗 후 첫 진입 페이지, ADR-006 Q2=(b)).
 *
 * 구성:
 *   1. 오늘의 핫 종목 hero 카드 — 등락률 절댓값 top 1, /stock/[code] 진입 유도.
 *   2. W0 오늘의 발견.
 *   3. W1 시장 지수 (KOSPI/KOSDAQ).
 *   4. W2 종목 히트맵 (선정 50종목, 1W/1M/3M 토글).
 *
 * 데이터:
 *   - hero: 일봉 시세 (DB) (fetchAllDailyQuotes). 실패 시 fixture 폴백.
 *   - W0~W6: app/widgets/default.tsx 재사용.
 */

import Link from "next/link";
import { WIDGET_REGISTRY } from "@/app/widgets/default";
import { fetchAllDailyQuotes } from "@/lib/data/db";
import { findByCode, UNIVERSE } from "@/lib/routing/universe";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { MarketChatPanel } from "./chat-panel";
import { CorrelationHeatmap } from "./correlation-heatmap";
import { getCorrelationMatrix } from "@/lib/market/correlation";
import { AnomaliesCard } from "./anomalies-card";
import { getAnomalies } from "@/lib/market/anomalies";

export const dynamic = "force-dynamic";

type HotStock = {
  code: string;
  name: string;
  sector: string;
  price: number;
  change: number;
  changePct: number;
  tone: "pos" | "neg" | "neu";
  date: string;
  source: "db" | "fixture";
};

async function loadHotStock(preferCode?: string): Promise<HotStock | null> {
  // 1순위 DB
  try {
    const map = await fetchAllDailyQuotes();
    const candidates: HotStock[] = [];
    for (const e of UNIVERSE) {
      const q = map.get(e.code);
      if (!q) continue;
      const change = q.last.close - q.prev.close;
      const changePct = q.prev.close ? (change / q.prev.close) * 100 : 0;
      candidates.push({
        code: e.code,
        name: e.name,
        sector: e.sector,
        price: q.last.close,
        change,
        changePct,
        tone: change > 0 ? "pos" : change < 0 ? "neg" : "neu",
        date: q.last.timestamp.toISOString().slice(0, 10),
        source: "db",
      });
    }
    if (candidates.length > 0) {
      // ?hot= 으로 사용자 명시 종목이 있으면 그것을 우선.
      if (preferCode) {
        const picked = candidates.find((c) => c.code === preferCode);
        if (picked) return picked;
      }
      candidates.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
      return candidates[0];
    }
  } catch {
    // DB 실패 → fixture 폴백
  }

  // fixture 폴백
  const fb: HotStock[] = [];
  for (const e of UNIVERSE) {
    const bars = getOhlcvSlice(e.code, "1Y") ?? [];
    if (bars.length < 2) continue;
    const last = bars[bars.length - 1];
    const prev = bars[bars.length - 2];
    const change = last.close - prev.close;
    const changePct = prev.close ? (change / prev.close) * 100 : 0;
    fb.push({
      code: e.code,
      name: e.name,
      sector: e.sector,
      price: last.close,
      change,
      changePct,
      tone: change > 0 ? "pos" : change < 0 ? "neg" : "neu",
      date: last.date,
      source: "fixture",
    });
  }
  if (fb.length === 0) return null;
  if (preferCode) {
    const picked = fb.find((c) => c.code === preferCode);
    if (picked) return picked;
  }
  fb.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  return fb[0];
}

type PageProps = {
  searchParams: Promise<{ hot?: string }>;
};

export default async function MarketPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const hotCode = sp.hot && /^\d{6}$/.test(sp.hot) ? sp.hot : undefined;
  const [hot, correlation, anomalies] = await Promise.all([
    loadHotStock(hotCode),
    getCorrelationMatrix().catch(() => null),
    getAnomalies().catch(() => null),
  ]);

  return (
    <main className="market-page market-grid">
      <div className="market-main">
        {hot && <HotStockHero hot={hot} />}

        {WIDGET_REGISTRY.W0.render()}
        <section className="grid-body">
          <div className="col-left">{WIDGET_REGISTRY.W1.render()}</div>
          <div className="col-right">{WIDGET_REGISTRY.W2.render()}</div>
        </section>

        <section className="card anomaly-card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">ALR</span>오늘의 시장 이상징후
            </div>
            <div className="card-meta dim">
              <span>4 룰 자동 탐지</span>
              <span>·</span>
              <span>1시간 캐시 · 종목 클릭 → 종목 페이지</span>
            </div>
          </div>
          <AnomaliesCard initial={anomalies} />
        </section>

        <section className="card heatmap-card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">COR</span>50종목 상관관계 히트맵
            </div>
            <div className="card-meta dim">
              <span>1Y 일수익률 Pearson</span>
              <span>·</span>
              <span>섹터순 정렬 · 셀 클릭 → 종목 페이지</span>
            </div>
          </div>
          <CorrelationHeatmap initial={correlation} />
        </section>
      </div>
      <aside className="market-chat-area">
        <MarketChatPanel
          hotCode={hot?.code}
          hotName={hot?.name}
          date={hot?.date ?? "—"}
        />
      </aside>
    </main>
  );
}

function HotStockHero({ hot }: { hot: HotStock }) {
  const meta = findByCode(hot.code);
  const sign = hot.change > 0 ? "+" : hot.change < 0 ? "−" : "";
  return (
    <section className={`hot-hero hot-hero-${hot.tone}`}>
      <div className="hot-hero-label">
        <span className="hot-hero-tag">오늘의 핫 종목</span>
        <span className="muted">선정 50종목 톱 · {hot.date} · 출처 {hot.source === "db" ? "StockNote DB" : "대체 산출 데이터"}</span>
      </div>
      <div className="hot-hero-body">
        <div className="hot-hero-name">
          <span className="hot-hero-stock-name">{hot.name}</span>
          <span className="hot-hero-stock-code">{hot.code}</span>
          {meta && (
            <span className={`hot-hero-market m-${meta.market.toLowerCase()}`}>
              {meta.market}
            </span>
          )}
          <span className="hot-hero-sector">{hot.sector}</span>
        </div>
        <div className="hot-hero-price">
          <span className="num hot-hero-price-num">
            {hot.price.toLocaleString("ko-KR")}
          </span>
          <span className={`hot-hero-change ${hot.tone}`}>
            <span className="num">
              {sign}
              {Math.abs(hot.change).toLocaleString("ko-KR")}
            </span>
            <span className="num">
              ({sign}
              {Math.abs(hot.changePct).toFixed(2)}%)
            </span>
          </span>
        </div>
      </div>
      <div className="hot-hero-cta">
        <Link href={`/stock/${hot.code}`} className="hot-hero-btn">
          {hot.name} 차트 보기 →
        </Link>
      </div>
    </section>
  );
}
