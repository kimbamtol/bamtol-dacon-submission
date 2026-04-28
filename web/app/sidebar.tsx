"use client";

/**
 * Sidebar — 모든 페이지 공유. usePathname으로 활성 nav 표시.
 *
 * ADR-006 피벗 후 메뉴 6개 (개선사항.md §3 IA):
 *   - 종목 탐색 (/explore) — 선정 50종목 그리드
 *   - 워치리스트 (/watchlist)
 *   - 시장 개요 (/market) — 첫 진입 (`/`은 redirect)
 *   - 전략 비교 (/strategies) — 준비 중
 *   - 발견 로그 (/findings) — 준비 중
 *   - 나만의 대시보드 (/my) — localStorage 위젯
 *
 * placeholder는 실제 라우팅은 작동, 페이지 안에서 "준비 중" 안내.
 * 활성 표시는 정확 경로 + `/stock/...`에서는 "종목 탐색" 활성.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WatchlistMini } from "@/app/components/watchlist-mini";

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  disabled?: boolean; // 클릭은 가능하나 "준비 중" 안내 페이지
  /** active 판정에 추가로 매칭할 prefix. */
  matchPrefixes?: readonly string[];
};

const NAV_ITEMS: NavItem[] = [
  {
    href: "/explore",
    label: "종목 탐색",
    matchPrefixes: ["/stock/"],
    icon: (
      <>
        <line x1="2" y1="14" x2="14" y2="14" strokeLinecap="round" />
        <rect x="3" y="9" width="2" height="4" />
        <rect x="7" y="6" width="2" height="7" />
        <rect x="11" y="3" width="2" height="10" />
      </>
    ),
  },
  {
    href: "/watchlist",
    label: "워치리스트",
    icon: (
      <>
        <path
          d="M4 2 L12 2 L12 14 L8 11 L4 14 Z"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  {
    href: "/market",
    label: "시장 개요",
    icon: (
      <>
        <rect x="2" y="2" width="5" height="5" rx="1" />
        <rect x="9" y="2" width="5" height="5" rx="1" />
        <rect x="2" y="9" width="5" height="5" rx="1" />
        <rect x="9" y="9" width="5" height="5" rx="1" />
      </>
    ),
  },
  {
    href: "/strategies",
    label: "전략 비교",
    badge: "10",
    icon: (
      <>
        <polygon points="8,2 13.5,6 11.5,13 4.5,13 2.5,6" />
        <line x1="8" y1="2" x2="8" y2="13" strokeOpacity="0.35" />
        <line x1="2.5" y1="6" x2="13.5" y2="6" strokeOpacity="0.35" />
        <line x1="4.5" y1="13" x2="11.5" y2="13" strokeOpacity="0.35" />
      </>
    ),
  },
  {
    href: "/backtesting",
    label: "백테스팅",
    badge: "live",
    icon: (
      <>
        <circle cx="8" cy="8" r="5.5" />
        <line x1="8" y1="4.5" x2="8" y2="8" strokeLinecap="round" />
        <line x1="8" y1="8" x2="10.5" y2="9.5" strokeLinecap="round" />
      </>
    ),
  },
  {
    href: "/findings",
    label: "발견 로그",
    disabled: true,
    icon: (
      <>
        <path
          d="M8 2 L9.2 6.4 L13.6 7.2 L9.6 8.4 L8 13 L6.4 8.4 L2.4 7.2 L6.8 6.4 Z"
          fill="currentColor"
          fillOpacity="0.12"
        />
        <line x1="13" y1="13" x2="14" y2="14" strokeOpacity="0.5" />
        <line x1="2" y1="2.5" x2="3" y2="3.5" strokeOpacity="0.5" />
      </>
    ),
  },
  {
    href: "/my",
    label: "나만의 대시보드",
    icon: (
      <>
        <rect x="2" y="2" width="12" height="12" rx="1.5" />
        <line x1="8" y1="5" x2="8" y2="11" strokeLinecap="round" />
        <line x1="5" y1="8" x2="11" y2="8" strokeLinecap="round" />
      </>
    ),
  },
];

function isActive(it: NavItem, pathname: string): boolean {
  if (pathname === it.href) return true;
  if (it.matchPrefixes) {
    for (const p of it.matchPrefixes) {
      if (pathname.startsWith(p)) return true;
    }
  }
  return false;
}

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="sidebar">
      <Link href="/market" className="logo">
        <span className="logo-mark"></span>
        <span className="logo-text">주식하는 밤톨이</span>
      </Link>

      <div className="nav-section">
        <div className="section-label">menu</div>
        {NAV_ITEMS.map((it) => {
          const active = isActive(it, pathname);
          return (
            <Link
              key={it.href}
              href={it.href}
              className={`nav-item${active ? " active" : ""}${it.disabled ? " disabled" : ""}`}
            >
              <svg
                className="icon"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                {it.icon}
              </svg>
              {it.label}
              {it.badge ? <span className="badge">{it.badge}</span> : null}
              {it.disabled ? (
                <span className="badge dim" title="다음 업데이트 예정">예정</span>
              ) : null}
            </Link>
          );
        })}
      </div>

      <div className="nav-section">
        <div className="section-label">watchlist</div>
        <WatchlistMini />
      </div>

      <div className="nav-section">
        <div className="section-label">strategies</div>
        <MiniRow name="모멘텀 60D" val="1.42" tone="pos" mono />
        <MiniRow name="RSI 역추세" val="1.08" tone="pos" mono />
        <MiniRow name="저변동성" val="0.94" tone="pos" mono />
      </div>

      <div className="sidebar-footer">
        <div className="footer-row">
          <span className="status-dot"></span>
          <span>Gemma 4 · ready</span>
        </div>
      </div>
    </aside>
  );
}

function MiniRow({
  code,
  name,
  val,
  tone,
  mono,
}: {
  /** 클릭 시 /stock/[code] 진입. 없으면 정적 행. */
  code?: string;
  name: string;
  val: string;
  tone: "pos" | "neg" | "neu";
  mono?: boolean;
}) {
  const valClass = ["val", mono ? "num" : null, tone].filter(Boolean).join(" ");
  const inner = (
    <>
      <span className="name">{name}</span>
      <span className={valClass}>{val}</span>
    </>
  );
  if (code) {
    return (
      <Link href={`/stock/${code}`} className="mini-row mini-row-link">
        {inner}
      </Link>
    );
  }
  return <div className="mini-row">{inner}</div>;
}
