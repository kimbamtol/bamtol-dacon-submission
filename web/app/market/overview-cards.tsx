/**
 * Overview 탭 — 5개 지수 카드 + 시장별 top gainers 3컬럼.
 * Server Component.
 */

import Link from "next/link";
import type { IndexCard } from "@/lib/data/indices";
import type { MarketBucket, Quote } from "@/lib/data/quotes-by-market";

function formatNumber(v: number, unit: string): string {
  if (unit === "usd") {
    if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
    if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    return `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function formatPriceForBucket(v: number, bucket: MarketBucket): string {
  if (bucket === "KR") return v.toLocaleString("ko-KR");
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function Spark({ values, positive }: { values: number[]; positive: boolean }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${36 - ((v - min) / range) * 32 - 2}`)
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 36" preserveAspectRatio="none">
      <polyline
        fill="none"
        stroke={positive ? "var(--positive, #34d399)" : "var(--negative, #f87171)"}
        strokeWidth="1.5"
        points={points}
      />
    </svg>
  );
}

export function IndicesRow({ indices }: { indices: IndexCard[] }) {
  return (
    <section className="card overview-indices">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">IDX</span>시장 지수 한눈에
        </div>
        <div className="card-meta dim">
          <span>3개 시장 · 5개 지수 · 일봉 종가</span>
        </div>
      </div>
      <div className="indices-grid">
        {indices.map((ix) => {
          const pos = ix.change >= 0;
          const sign = ix.change > 0 ? "+" : ix.change < 0 ? "−" : "";
          const tone = ix.change > 0 ? "pos" : ix.change < 0 ? "neg" : "neu";
          const btcDom = ix.code === "CRYPTO_CAP" && ix.extra && typeof ix.extra["btc_dominance_pct"] === "number"
            ? (ix.extra["btc_dominance_pct"] as number)
            : null;
          return (
            <div key={ix.code} className="index-cell">
              <div className="index-name">{ix.name}</div>
              <div className="num index-value">{formatNumber(ix.value, ix.unit)}</div>
              <div className={`num index-change ${tone}`}>
                {sign}{formatNumber(Math.abs(ix.change), ix.unit)} ({sign}{Math.abs(ix.changePct).toFixed(2)}%)
              </div>
              <Spark values={ix.history.map((h) => h.value)} positive={pos} />
              {btcDom !== null && (
                <div className="index-extra dim">BTC dominance: <span className="num">{btcDom.toFixed(1)}%</span></div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StockNameCell({ q }: { q: Quote; bucket: MarketBucket }) {
  return (
    <Link href={`/stock/${q.code}`} className="stock-link">
      <span className="stock-name">{q.name}</span>
      <span className="stock-code">{q.code}</span>
    </Link>
  );
}

function GainerColumn({
  bucket,
  gainers,
  title,
  icon,
  badge,
}: {
  bucket: MarketBucket;
  gainers: Quote[];
  title: string;
  icon: string;
  badge: string;
}) {
  return (
    <div className="card gainer-card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">{icon}</span>{title}
        </div>
        <div className="card-meta dim">
          <span>{badge}</span>
        </div>
      </div>
      {gainers.length === 0 ? (
        <div className="empty">데이터 없음</div>
      ) : (
        <table className="gainer-table">
          <thead>
            <tr>
              <th>종목</th>
              <th className="num-col">{bucket === "KR" ? "원" : "USD"}</th>
              <th className="num-col">변동률</th>
            </tr>
          </thead>
          <tbody>
            {gainers.map((g) => (
              <tr key={g.code}>
                <td>
                  <StockNameCell q={g} bucket={bucket} />
                </td>
                <td className="num num-col">{formatPriceForBucket(g.last, bucket)}</td>
                <td className={`num num-col ${g.changePct > 0 ? "pos" : g.changePct < 0 ? "neg" : "neu"}`}>
                  {g.changePct > 0 ? "+" : ""}{g.changePct.toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function GainersGrid({
  krGainers,
  usGainers,
  cryptoGainers,
}: {
  krGainers: Quote[];
  usGainers: Quote[];
  cryptoGainers: Quote[];
}) {
  return (
    <section className="gainers-grid">
      <GainerColumn bucket="KR"     gainers={krGainers}     title="한국 — 오늘의 급등" icon="🇰🇷" badge="KOSPI/KOSDAQ 50종 top 5" />
      <GainerColumn bucket="US"     gainers={usGainers}     title="미국 — 오늘의 급등" icon="🇺🇸" badge="S&P/NASDAQ 50종 top 5" />
      <GainerColumn bucket="CRYPTO" gainers={cryptoGainers} title="코인 — 오늘의 변동"  icon="₿"  badge="BTC/ETH/SOL/XRP" />
    </section>
  );
}
