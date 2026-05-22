/**
 * /market — 시장 개요. 자산군 탭(Overview/한국/미국/코인) 지원.
 *
 * 데이터 소스:
 *   - getIndices() — 5개 지수 (DB)
 *   - getAllMarketsQuotes() — 시장별 quotes (KR 50 + US 50 + Crypto 4)
 *   - 기존: hot stock, anomalies, correlation (KR universe 한정)
 */

import Link from "next/link";
import { WIDGET_REGISTRY } from "@/app/widgets/default";
import { fetchAllDailyQuotes } from "@/lib/data/db";
import { findByCode, UNIVERSE } from "@/lib/routing/universe";
import { getOhlcvSlice } from "@/lib/data/snapshot";
import { MarketChatPanel } from "./chat-panel";
import { SectorCorrelationCard } from "./sector-correlation-card";
import { SectorPromptCard } from "./sector-prompt-card";
import { SECTORS, type Sector } from "@/lib/routing/universe";
import { AnomaliesCard } from "./anomalies-card";
import { getAnomalies } from "@/lib/market/anomalies";
import { getIndices } from "@/lib/data/indices";
import {
  getAllMarketsQuotes,
  getLatestDataDate,
  quotesByBucket,
  topGainers,
  type MarketBucket,
  type Quote,
} from "@/lib/data/quotes-by-market";
import { GainersGrid, IndicesRow } from "./overview-cards";
import { MarketTabNav, parseTab, type MarketTab } from "./tab-nav";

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
      if (preferCode) {
        const picked = candidates.find((c) => c.code === preferCode);
        if (picked) return picked;
      }
      candidates.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
      return candidates[0];
    }
  } catch {
    // fall through to fixture
  }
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
  searchParams: Promise<{ hot?: string; tab?: string; show_corr?: string }>;
};

export default async function MarketPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const tab: MarketTab = parseTab(sp.tab);
  const hotCode = sp.hot && /^\d{6}$/.test(sp.hot) ? sp.hot : undefined;
  const showCorr =
    sp.show_corr && (SECTORS as readonly string[]).includes(sp.show_corr)
      ? (sp.show_corr as Sector)
      : undefined;

  // 모든 탭에서 공통으로 필요한 데이터 (헤더의 latest data date용)
  const allQuotes = await getAllMarketsQuotes().catch(() => [] as Quote[]);
  const latestDate = getLatestDataDate(allQuotes);

  return (
    <main className="market-page market-grid">
      <div className="market-main">
        <div className="market-tabbar">
          <MarketTabNav active={tab} preservedQuery={hotCode ? { hot: hotCode } : undefined} />
          {latestDate && (
            <div className="latest-date dim">
              <span>최신 데이터:</span>
              <span className="num">{latestDate}</span>
            </div>
          )}
        </div>

        {tab === "overview" && <OverviewTab quotes={allQuotes} />}
        {tab === "kr" && <KoreaTab hotCode={hotCode} showCorrSector={showCorr} />}
        {tab === "us" && <SimpleMarketTab bucket="US" quotes={allQuotes} title="미국 시장" hotIcon="🇺🇸" priceLabel="USD" />}
        {tab === "crypto" && <SimpleMarketTab bucket="CRYPTO" quotes={allQuotes} title="코인 시장 (4종 PoC)" hotIcon="₿" priceLabel="USD" />}
      </div>
      <aside className="market-chat-area">
        <MarketChatPanel
          hotCode={hotCode}
          hotName={undefined}
          date={latestDate ?? "—"}
          allowedCodes={Array.from(
            new Set([...UNIVERSE.map((u) => u.code), ...allQuotes.map((q) => q.code)]),
          )}
        />
      </aside>
    </main>
  );
}

async function OverviewTab({ quotes }: { quotes: Quote[] }) {
  const indices = await getIndices().catch(() => []);
  return (
    <>
      <section className="card concept-callout">
        <div className="concept-callout-body">
          <span className="concept-callout-tag">Skills 기반 AI 오케스트레이션</span>
          <h2 className="concept-callout-title">
            자연어 질문 → AI가 답변에 맞춰 <strong>위젯·분석 카드를 즉시 재조립</strong>
          </h2>
          <p className="concept-callout-desc">
            동일한 50종 데이터를 Skills 묶음(라우팅·분석·시각화·인사이트·디자인)으로 일관되게
            엮어 Gemma 4가 메뉴 컨텍스트에 맞는 답을 만듭니다. 우측 채팅에서 바로 체험해보세요.
          </p>
          <div className="concept-callout-examples">
            <code>"오늘 강세 섹터"</code>
            <code>"#섹터상관 반도체"</code>
            <code>"삼성전자 골든크로스 백테스트"</code>
          </div>
        </div>
      </section>
      <IndicesRow indices={indices} />
      <GainersGrid
        krGainers={topGainers(quotes, "KR", 5)}
        usGainers={topGainers(quotes, "US", 5)}
        cryptoGainers={topGainers(quotes, "CRYPTO", 4)}
      />
      <section className="card overview-callout">
        <div className="callout-body">
          <span className="callout-tag">AI 튜터</span>
          <span className="callout-text">
            우측 채팅에 자연어로 질문하세요. "오늘 NVDA 왜 올랐어?" / "한미반도체에 RSI 추가" / "이 차트 백테스트 해줘"
          </span>
        </div>
      </section>
    </>
  );
}

async function KoreaTab({
  hotCode,
  showCorrSector,
}: {
  hotCode?: string;
  showCorrSector?: Sector;
}) {
  const [hot, anomalies] = await Promise.all([
    loadHotStock(hotCode),
    getAnomalies().catch(() => null),
  ]);
  return (
    <>
      {hot && <HotStockHero hot={hot} />}
      {WIDGET_REGISTRY.W0.render()}
      <section className="grid-body">
        <div className="col-left">{WIDGET_REGISTRY.W1.render()}</div>
        <div className="col-right">{WIDGET_REGISTRY.W2.render()}</div>
      </section>

      <section className="card anomaly-card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">ALR</span>한국 — 오늘의 시장 이상징후
          </div>
          <div className="card-meta dim">
            <span>4 룰 자동 탐지</span>
            <span>·</span>
            <span>1시간 캐시 · 종목 클릭 → 종목 페이지</span>
          </div>
        </div>
        <AnomaliesCard initial={anomalies} />
      </section>

      {showCorrSector ? (
        <SectorCorrelationCard sector={showCorrSector} />
      ) : (
        <SectorPromptCard />
      )}
    </>
  );
}

function SimpleMarketTab({
  bucket,
  quotes,
  title,
  hotIcon,
  priceLabel,
}: {
  bucket: MarketBucket;
  quotes: Quote[];
  title: string;
  hotIcon: string;
  priceLabel: string;
}) {
  const market = quotesByBucket(quotes, bucket);
  const sorted = market.slice().sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  const hero = sorted[0];
  return (
    <>
      {hero && (
        <section className={`hot-hero hot-hero-${hero.changePct > 0 ? "pos" : hero.changePct < 0 ? "neg" : "neu"}`}>
          <div className="hot-hero-label">
            <span className="hot-hero-tag">{hotIcon} {title} — 오늘의 핫 종목</span>
            <span className="muted">{hero.asOf} · {hero.market} · {hero.sector || "—"}</span>
          </div>
          <div className="hot-hero-body">
            <div className="hot-hero-name">
              <span className="hot-hero-stock-name">{hero.name}</span>
              <span className="hot-hero-stock-code">{hero.code}</span>
            </div>
            <div className="hot-hero-price">
              <span className="num hot-hero-price-num">
                {bucket === "KR" ? hero.last.toLocaleString("ko-KR") : `$${hero.last.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
              </span>
              <span className={`hot-hero-change ${hero.changePct > 0 ? "pos" : hero.changePct < 0 ? "neg" : "neu"}`}>
                <span className="num">
                  {hero.change > 0 ? "+" : hero.change < 0 ? "−" : ""}{Math.abs(hero.change).toLocaleString("en-US", { maximumFractionDigits: 2 })}
                </span>
                <span className="num">
                  ({hero.change > 0 ? "+" : ""}{hero.changePct.toFixed(2)}%)
                </span>
              </span>
            </div>
          </div>
          <div className="hot-hero-cta">
            <Link href={`/stock/${hero.code}`} className="hot-hero-btn">
              {hero.name} 차트 보기 →
            </Link>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">{bucket === "CRYPTO" ? "CRP" : "EQT"}</span>
            {title} — 변동률 순위
          </div>
          <div className="card-meta dim">
            <span>{market.length}종 · 일봉 종가 기준</span>
          </div>
        </div>
        <table className="gainer-table">
          <thead>
            <tr>
              <th>종목</th>
              <th>섹터</th>
              <th className="num-col">{priceLabel}</th>
              <th className="num-col">변동률</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((q) => (
              <tr key={q.code}>
                <td>
                  <Link href={`/stock/${q.code}`} className="stock-link">
                    <span className="stock-name">{q.name}</span>
                    <span className="stock-code">{q.code}</span>
                  </Link>
                </td>
                <td className="dim">{q.sector || "—"}</td>
                <td className="num num-col">
                  {bucket === "KR" ? q.last.toLocaleString("ko-KR") : `$${q.last.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                </td>
                <td className={`num num-col ${q.changePct > 0 ? "pos" : q.changePct < 0 ? "neg" : "neu"}`}>
                  {q.changePct > 0 ? "+" : ""}{q.changePct.toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card overview-callout">
        <div className="callout-body">
          <span className="callout-tag">Skills.md 범용성</span>
          <span className="callout-text">
            ALR/COR 등 고급 분석 카드는 현재 한국 50종목 universe 한정 PoC. 동일 분석 룰 (RSI 과매도 / 볼륨 폭증 / Pearson 상관)을 본 시장에 그대로 적용 가능 — Skills.md 자산군 무관 설계.
          </span>
        </div>
      </section>
    </>
  );
}

function HotStockHero({ hot }: { hot: HotStock }) {
  const meta = findByCode(hot.code);
  const sign = hot.change > 0 ? "+" : hot.change < 0 ? "−" : "";
  return (
    <section className={`hot-hero hot-hero-${hot.tone}`}>
      <div className="hot-hero-label">
        <span className="hot-hero-tag">오늘의 핫 종목</span>
        <span className="muted">선정 50종목 톱 · {hot.date} · 출처 {hot.source === "db" ? "KIS Open API" : "대체 산출 데이터"}</span>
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
