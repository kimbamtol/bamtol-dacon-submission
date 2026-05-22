"use client";

/**
 * /watchlist 클라이언트 — localStorage 워치리스트와 server prefetch quote map 결합.
 */

import Link from "next/link";
import { findByCode } from "@/lib/routing/universe";
import {
  useEnsureSeed,
  useWatchlist,
  removeWatch,
  addWatch,
  clearWatch,
} from "@/lib/watchlist/store";
import { useRouter } from "next/navigation";
import { GenericChatPanel } from "@/app/components/chat/generic-chat-panel";
import {
  parseWatchlistAction,
  summarizeWatchlistAction,
  type WatchlistAction,
} from "@/lib/actions/watchlist-schema";
import { UNIVERSE } from "@/lib/routing/universe";

export type Quote = {
  price: number;
  change: number;
  changePct: number;
};

type Props = {
  quotes: Record<string, Quote>;
  source: "db" | "fixture";
  date: string | null;
};

function tone(change: number): "pos" | "neg" | "neu" {
  return change > 0 ? "pos" : change < 0 ? "neg" : "neu";
}

function fmtChangePct(pct: number): string {
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  return `${sign}${Math.abs(pct).toFixed(2)}%`;
}

export function WatchlistClient({ quotes, source, date }: Props) {
  useEnsureSeed();
  const { codes } = useWatchlist();
  const router = useRouter();
  const sourceLabel = source === "db" ? "일봉 시세 (DB)" : "대체 산출 데이터";
  const universeCodes = UNIVERSE.map((u) => u.code);

  const applyAction = (a: WatchlistAction) => {
    switch (a.kind) {
      case "add_watch":
        addWatch(a.code);
        break;
      case "remove_watch":
        removeWatch(a.code);
        break;
      case "clear_watch":
        clearWatch();
        break;
      case "goto_stock":
        router.push(`/stock/${a.code}`);
        break;
      case "no_action":
        break;
    }
  };

  return (
    <main className="dashboard watchlist-grid">
      <div className="watchlist-main">
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">W3</span>워치리스트
          </div>
          <div className="card-meta">
            {codes.length}종목 · 출처 {sourceLabel}
            {date ? ` · 거래일 ${date}` : ""}
          </div>
        </div>

        {codes.length === 0 ? (
          <div className="watchlist-empty-body">
            <h3 className="watchlist-empty-title">워치리스트가 비어 있습니다</h3>
            <p className="watchlist-empty-desc">
              관심 종목을 추가해 시세·등락·뉴스 컨텍스트를 한눈에 추적하세요.
            </p>
            <div className="watchlist-empty-ways">
              <div className="watchlist-empty-way">
                <span className="watchlist-empty-way-num">1</span>
                <div>
                  <div className="watchlist-empty-way-head">우측 AI 채팅에 자연어로 추가</div>
                  <code className="watchlist-empty-way-cmd">#삼성전자 추가</code>
                  <span className="dim"> · </span>
                  <code className="watchlist-empty-way-cmd">#NAVER 추가</code>
                </div>
              </div>
              <div className="watchlist-empty-way">
                <span className="watchlist-empty-way-num">2</span>
                <div>
                  <div className="watchlist-empty-way-head">종목 페이지에서 ★ 버튼</div>
                  <Link className="link-underline" href="/explore">종목 탐색</Link>{" "}
                  <span className="dim">또는</span>{" "}
                  <Link className="link-underline" href="/market?tab=kr">시장 개요</Link>
                  <span className="dim">에서 종목 클릭 → 우상단 ★</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="watchlist-table">
            <div className="watchlist-row head dim num">
              <span>종목</span>
              <span>섹터</span>
              <span style={{ textAlign: "right" }}>현재가 (KRW)</span>
              <span style={{ textAlign: "right" }}>1D</span>
              <span>액션</span>
            </div>
            {codes.map((code) => {
              const meta = findByCode(code);
              if (!meta) return null;
              const q = quotes[code];
              const t = q ? tone(q.change) : "neu";
              return (
                <div className="watchlist-row" key={code}>
                  <span className="name">
                    <Link href={`/stock/${code}`} className="watchlist-link">
                      {meta.name}
                    </Link>{" "}
                    <span className="ticker">{code}</span>
                  </span>
                  <span className="sector dim">{meta.sector}</span>
                  <span
                    className="price num"
                    style={{ textAlign: "right" }}
                  >
                    {q ? q.price.toLocaleString("ko-KR") : "—"}
                  </span>
                  <span
                    className={`change num ${t}`}
                    style={{ textAlign: "right" }}
                  >
                    {q ? fmtChangePct(q.changePct) : "—"}
                  </span>
                  <span>
                    <button
                      type="button"
                      className="watchlist-remove"
                      onClick={() => removeWatch(code)}
                      title={`${meta.name} 워치리스트에서 제거`}
                    >
                      제거
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">·</span>안내
          </div>
          <div className="card-meta">이 브라우저에 저장 · 다른 기기에는 동기화되지 않음</div>
        </div>
        <div className="placeholder-body">
          <p className="muted">
            상단 헤더 검색창에 종목명·코드·별칭을 입력하면 종목 상세 페이지로 즉시
            이동합니다. 종목 페이지의 ★ 버튼으로 워치리스트에 추가/제거하세요.
          </p>
          <Link className="placeholder-cta" href="/market">
            ← 시장 개요로 돌아가기
          </Link>
        </div>
      </section>
      </div>

      <aside className="watchlist-chat-area">
        <GenericChatPanel<WatchlistAction>
          apiPath="/api/watchlist/chat/stream"
          dangerousKinds={["add_watch"]}
          body={{ watchedCodes: codes }}
          parseAction={(text, nonce) =>
            parseWatchlistAction(text, nonce, universeCodes, {
              currentWatched: codes,
            })
          }
          summarizeAction={summarizeWatchlistAction}
          applyAction={applyAction}
          headerLabel="튜터"
          headerMeta=""
          contextKey={`watchlist-${codes.join("-")}`}
          introMessage={`안녕하세요. **워치리스트 큐레이터**입니다. 보유 ${codes.length}종목을 보고 있어요.\n\n**\`#\`로 시작하면 액션** (예: \`#한미반도체 추가\`, \`#NAVER 제거\`).\n그 외 자연어는 정보 답변.`}
          contextSwitchMessage={`${codes.length}종목 보유 컨텍스트로 전환했습니다.`}
          suggestions={[
            "섹터 분산 어때?",
            "비슷한 종목 더",
            "#한미반도체 추가",
            "#전체 비우기",
          ]}
          placeholder="질문은 자연어 / 액션은 # 으로 시작 (예: #삼성전자 추가)"
        />
      </aside>
    </main>
  );
}
