/**
 * /market 자산군 탭 — Server Component (URL ?tab=).
 *
 * 4 탭: overview / kr / us / crypto. 기본 = overview.
 * Link 기반 무상태(서버) — JS 없이 동작.
 */

import Link from "next/link";

export type MarketTab = "overview" | "kr" | "us" | "crypto";

const TABS: { key: MarketTab; label: string; icon?: string }[] = [
  { key: "overview", label: "Overview", icon: "📊" },
  { key: "kr",       label: "한국",     icon: "🇰🇷" },
  { key: "us",       label: "미국",     icon: "🇺🇸" },
  { key: "crypto",   label: "코인",     icon: "₿" },
];

export function MarketTabNav({ active, preservedQuery }: { active: MarketTab; preservedQuery?: Record<string, string> }) {
  // ?hot= 등 KR 탭에서 의미 있는 query는 탭 전환 후에도 유지.
  // overview/us/crypto 탭에서는 hot이 무시되지만, KR 복귀 시 살아남도록 URL에 보존.
  const extras = preservedQuery
    ? Object.entries(preservedQuery)
        .filter(([k, v]) => k !== "tab" && v != null && v !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    : [];
  return (
    <div className="market-tabs">
      {TABS.map((t) => {
        const params: string[] = t.key === "overview" ? [] : [`tab=${t.key}`];
        params.push(...extras);
        const href = params.length === 0 ? "/market" : `/market?${params.join("&")}`;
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

export function parseTab(raw: string | undefined): MarketTab {
  if (raw === "kr" || raw === "us" || raw === "crypto") return raw;
  return "overview";
}
