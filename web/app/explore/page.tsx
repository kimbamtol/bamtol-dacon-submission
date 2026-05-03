/**
 * /explore — 종목 탐색 (4 탭: 전체 / 한국 / 미국 / 코인).
 *
 * 데이터 소스:
 *   - getAllMarketsQuotes() — KR/US/CRYPTO 모든 종목의 일봉 변동률.
 *   - 통화 표시는 자산군별 (KR=원, US/CRYPTO=USD) — 토글은 종목 페이지에서.
 *
 * URL:
 *   /explore               → 전체 탭
 *   /explore?tab=kr|us|crypto
 *   /explore?tab=kr&sector=반도체
 */

import Link from "next/link";
import { getAllMarketsQuotes, type MarketBucket, type Quote } from "@/lib/data/quotes-by-market";
import { ExploreChatPanel } from "./chat-panel";
import { ExploreTabNav, parseExploreTab, type ExploreTab } from "./tab-nav";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ tab?: string; sector?: string }>;
};

export default async function ExplorePage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const tab = parseExploreTab(sp.tab);
  const selectedSector = sp.sector?.trim() || undefined;

  let quotes: Quote[] = [];
  try {
    quotes = await getAllMarketsQuotes();
  } catch {
    quotes = [];
  }

  const dataDate = latestDate(quotes);

  return (
    <main className="explore-page explore-shell">
      <div className="explore-main">
        <section className="explore-intro card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">EXP</span>종목 탐색
            </div>
            <div className="card-meta">
              총 {quotes.length}종목 · 4 자산군{dataDate ? ` · 거래일 ${dataDate}` : ""}
            </div>
          </div>
          <div className="muted">
            카드를 클릭하면 종목 상세 페이지로 이동합니다. 상단 검색창에서도
            종목명·코드·별칭으로 즉시 검색할 수 있습니다.
          </div>
          <ExploreTabNav active={tab} />
        </section>

        {tab === "all" && (
          <AllTab quotes={quotes} selectedSector={selectedSector} />
        )}
        {tab === "kr" && (
          <BucketTab bucket="KR" quotes={quotes} selectedSector={selectedSector} />
        )}
        {tab === "us" && (
          <BucketTab bucket="US" quotes={quotes} selectedSector={selectedSector} />
        )}
        {tab === "crypto" && (
          <BucketTab bucket="CRYPTO" quotes={quotes} selectedSector={selectedSector} />
        )}
      </div>

      <aside className="explore-chat-area">
        <ExploreChatPanel selectedSector={selectedSector} />
      </aside>
    </main>
  );
}

// ─────────────────────────────────────────────────────────
// 전체 탭

function AllTab({
  quotes,
  selectedSector,
}: {
  quotes: Quote[];
  selectedSector?: string;
}) {
  const krList = quotes.filter((q) => q.bucket === "KR");
  const usList = quotes.filter((q) => q.bucket === "US");
  const cryptoList = quotes.filter((q) => q.bucket === "CRYPTO");

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">SEC</span>섹터별 종목 분류
          </div>
          <div className="card-meta dim">
            <span>{quotes.length}종목 · 3 자산군</span>
            {selectedSector && (
              <span className="explore-active-filter">
                <span>필터: <strong>{selectedSector}</strong></span>
                <Link href="/explore" className="filter-clear" title="필터 해제">× 해제</Link>
              </span>
            )}
          </div>
        </div>
        <div className="explore-all-filter">
          <BucketSectorPills
            bucket="KR"
            label="🇰🇷 한국 주식"
            list={krList}
            selectedSector={selectedSector}
          />
          <BucketSectorPills
            bucket="US"
            label="🇺🇸 미국 주식"
            list={usList}
            selectedSector={selectedSector}
          />
          <BucketSectorPills
            bucket="CRYPTO"
            label="₿ 코인"
            list={cryptoList}
            selectedSector={selectedSector}
          />
        </div>
      </section>

      {selectedSector ? (
        <FilteredAllSection quotes={quotes} selectedSector={selectedSector} />
      ) : (
        <>
          <BucketSection bucket="KR"     quotes={quotes} title="🇰🇷 한국 주식" />
          <BucketSection bucket="US"     quotes={quotes} title="🇺🇸 미국 주식" />
          <BucketSection bucket="CRYPTO" quotes={quotes} title="₿ 코인" />
        </>
      )}
    </>
  );
}

function BucketSectorPills({
  bucket,
  label,
  list,
  selectedSector,
}: {
  bucket: MarketBucket;
  label: string;
  list: Quote[];
  selectedSector?: string;
}) {
  if (list.length === 0) return null;
  const groups = groupBySector(list);
  const sorted = Array.from(groups.entries()).sort(([a], [b]) =>
    a.localeCompare(b, "ko"),
  );
  return (
    <div className={`eaf-row bucket-${bucket.toLowerCase()}`}>
      <div className="eaf-row-head">
        <span className="eaf-label">
          <span className="eaf-icon">{label.split(" ")[0]}</span>
          <span>{label.split(" ").slice(1).join(" ")}</span>
        </span>
        <span className="eaf-count">{list.length}종목 · {sorted.length}섹터</span>
      </div>
      <div className="eaf-pills">
        {sorted.map(([sector, items]) => (
          <Link
            key={sector}
            href={`/explore?sector=${encodeURIComponent(sector)}`}
            className={`sector-tab${selectedSector === sector ? " is-active" : ""}`}
          >
            {sector || "기타"} <span className="st-count">({items.length})</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function FilteredAllSection({
  quotes,
  selectedSector,
}: {
  quotes: Quote[];
  selectedSector: string;
}) {
  const filtered = quotes.filter((q) => q.sector === selectedSector);
  if (filtered.length === 0) {
    return (
      <section className="card">
        <div className="empty">"{selectedSector}" 섹터 종목이 없습니다.</div>
      </section>
    );
  }
  return (
    <section className="card explore-bucket-section">
      <div className="card-header">
        <div className="card-title">{selectedSector}</div>
        <div className="card-meta dim">{filtered.length}종목</div>
      </div>
      <div className="explore-grid">
        {filtered.map((q) => (
          <StockCard key={q.code} q={q} />
        ))}
      </div>
    </section>
  );
}

function BucketSection({
  bucket,
  quotes,
  title,
}: {
  bucket: MarketBucket;
  quotes: Quote[];
  title: string;
}) {
  const list = quotes.filter((q) => q.bucket === bucket);
  if (list.length === 0) return null;
  const groups = groupBySector(list);
  const tabHref =
    bucket === "KR" ? "/explore?tab=kr"
    : bucket === "US" ? "/explore?tab=us"
    : "/explore?tab=crypto";
  const sortedGroups = Array.from(groups.entries()).sort(([a], [b]) =>
    a.localeCompare(b, "ko"),
  );
  const bucketClass = `bucket-${bucket.toLowerCase()}`;
  return (
    <section className={`card explore-bucket-section ${bucketClass}`}>
      <div className="card-header">
        <div className="card-title">{title}</div>
        <div className="card-meta">
          <span className="dim">{list.length}종목 · {groups.size}섹터</span>
          <Link className="ebs-link" href={tabHref}>전체 보기 →</Link>
        </div>
      </div>
      <div className="explore-bucket-sectors">
        {sortedGroups.map(([sector, items]) => (
          <div key={sector} className="explore-sector-block">
            <div className="explore-sector-block-head">
              <span className="esb-sector">{sector || "기타"}</span>
              <span className="esb-count dim">{items.length}종목</span>
            </div>
            <div className="explore-grid">
              {items.map((q) => (
                <StockCard key={q.code} q={q} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────
// KR / US / Crypto 탭

function BucketTab({
  bucket,
  quotes,
  selectedSector,
}: {
  bucket: MarketBucket;
  quotes: Quote[];
  selectedSector?: string;
}) {
  const list = quotes.filter((q) => q.bucket === bucket);
  if (list.length === 0) {
    return (
      <section className="card">
        <div className="empty">{bucketLabel(bucket)} 데이터가 아직 없습니다.</div>
      </section>
    );
  }
  const groups = groupBySector(list);
  const filteredList = selectedSector
    ? list.filter((q) => q.sector === selectedSector)
    : list;

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">{bucketIcon(bucket)}</span>
            {bucketLabel(bucket)}
          </div>
          <div className="card-meta dim">
            {list.length}종목 · {groups.size}섹터
            {selectedSector ? ` · 필터: ${selectedSector}` : ""}
          </div>
        </div>
        <SectorFilterBar
          bucket={bucket}
          groups={groups}
          totalCount={list.length}
          selectedSector={selectedSector}
        />
      </section>

      {Array.from(groups.entries())
        .filter(([sector]) => !selectedSector || sector === selectedSector)
        .sort(([a], [b]) => a.localeCompare(b, "ko"))
        .map(([sector, items]) => (
          <section
            key={sector}
            className={`explore-sector card explore-bucket-section bucket-${bucket.toLowerCase()}`}
          >
            <div className="card-header">
              <div className="card-title">
                <span className="widget-id">SEC</span>{sector || "기타"}
              </div>
              <div className="card-meta">{items.length}종목</div>
            </div>
            <div className="explore-grid">
              {items.map((q) => (
                <StockCard key={q.code} q={q} />
              ))}
            </div>
          </section>
        ))}

      {selectedSector && filteredList.length === 0 && (
        <section className="card">
          <div className="empty">필터에 해당하는 종목이 없습니다.</div>
        </section>
      )}
    </>
  );
}

function SectorFilterBar({
  bucket,
  groups,
  totalCount,
  selectedSector,
}: {
  bucket: MarketBucket;
  groups: Map<string, Quote[]>;
  totalCount: number;
  selectedSector?: string;
}) {
  const tabKey = bucket === "KR" ? "kr" : bucket === "US" ? "us" : "crypto";
  return (
    <div className="explore-sector-toggle">
      <Link
        href={`/explore?tab=${tabKey}`}
        className={`sector-tab${!selectedSector ? " is-active" : ""}`}
      >
        전체 ({totalCount})
      </Link>
      {Array.from(groups.entries())
        .sort(([a], [b]) => a.localeCompare(b, "ko"))
        .map(([sector, items]) => (
          <Link
            key={sector}
            href={`/explore?tab=${tabKey}&sector=${encodeURIComponent(sector)}`}
            className={`sector-tab${selectedSector === sector ? " is-active" : ""}`}
          >
            {sector || "기타"} ({items.length})
          </Link>
        ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Card

function StockCard({ q }: { q: Quote }) {
  const tone: "pos" | "neg" | "neu" =
    q.change > 0 ? "pos" : q.change < 0 ? "neg" : "neu";
  const bucketClass = `bucket-${q.bucket.toLowerCase()}`;
  return (
    <Link href={`/stock/${q.code}`} className={`explore-card ${bucketClass}`}>
      <div className="ec-top">
        <span className="ec-name">{q.name}</span>
        <span className={`ec-market m-${q.market.toLowerCase()}`}>{q.market}</span>
      </div>
      <div className="ec-mid">
        <span className="ec-code">{q.code}</span>
        <span className="ec-price num">{formatPriceForBucket(q.last, q.bucket)}</span>
      </div>
      <div className={`ec-change num ${tone}`}>
        {q.change > 0 ? "+" : q.change < 0 ? "−" : ""}
        {Math.abs(q.changePct).toFixed(2)}%
      </div>
    </Link>
  );
}

function formatPriceForBucket(v: number, bucket: MarketBucket): string {
  if (bucket === "KR") return v.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function bucketLabel(b: MarketBucket): string {
  return b === "KR" ? "한국 주식" : b === "US" ? "미국 주식" : "코인";
}

function bucketIcon(b: MarketBucket): string {
  return b === "KR" ? "🇰🇷" : b === "US" ? "🇺🇸" : "₿";
}

// ─────────────────────────────────────────────────────────
// helpers

function groupBySector(quotes: Quote[]): Map<string, Quote[]> {
  const m = new Map<string, Quote[]>();
  for (const q of quotes) {
    const key = q.sector || "기타";
    let arr = m.get(key);
    if (!arr) {
      arr = [];
      m.set(key, arr);
    }
    arr.push(q);
  }
  return m;
}

function latestDate(quotes: Quote[]): string | null {
  let max: string | null = null;
  for (const q of quotes) {
    if (max === null || q.asOf > max) max = q.asOf;
  }
  return max;
}
