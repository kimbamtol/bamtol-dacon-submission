/**
 * /explore 자산군 탭 — Server Component (URL ?tab=).
 *
 * 4 탭: all / kr / us / crypto. 기본 = all.
 * 탭 전환 시 ?sector=는 의미 다를 가능성 높아 보존하지 않음.
 */

import Link from "next/link";

export type ExploreTab = "all" | "kr" | "us" | "crypto";

const TABS: { key: ExploreTab; label: string; icon?: string }[] = [
  { key: "all",    label: "전체",     icon: "🌐" },
  { key: "kr",     label: "한국 주식", icon: "🇰🇷" },
  { key: "us",     label: "미국 주식", icon: "🇺🇸" },
  { key: "crypto", label: "코인",     icon: "₿" },
];

export function ExploreTabNav({ active }: { active: ExploreTab }) {
  return (
    <div className="market-tabs">
      {TABS.map((t) => {
        const href = t.key === "all" ? "/explore" : `/explore?tab=${t.key}`;
        const cls = `market-tab ${active === t.key ? "is-active" : ""}`;
        return (
          <Link key={t.key} href={href} className={cls}>
            {t.icon && <span aria-hidden>{t.icon}</span>}
            <span>{t.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

export function parseExploreTab(raw: string | undefined): ExploreTab {
  if (raw === "kr" || raw === "us" || raw === "crypto") return raw;
  return "all";
}
