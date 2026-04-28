"use client";

/**
 * WatchlistMini — sidebar 워치리스트 미니 리스트 (R3-14).
 *
 * localStorage 기반으로 사용자가 토글한 종목을 5개까지 표시.
 * 빈 상태(코드 0개)에는 "★ 종목 페이지에서 추가" 안내.
 *
 * 등락률은 일단 정적 fixture(임시) — 향후 DB 1D 2봉 fetch로 교체 가능.
 */

import Link from "next/link";
import { useWatchlist } from "@/lib/watchlist/store";
import { findByCode } from "@/lib/routing/universe";

const STATIC_PCT: Record<string, { val: string; tone: "pos" | "neg" | "neu" }> = {
  "005930": { val: "+1.4%", tone: "pos" },
  "000660": { val: "+2.8%", tone: "pos" },
  "035420": { val: "−0.6%", tone: "neg" },
  "035720": { val: "−1.1%", tone: "neg" },
  "042700": { val: "+5.2%", tone: "pos" },
};

const MAX = 5;

export function WatchlistMini() {
  const { codes } = useWatchlist();
  const display = codes.slice(0, MAX);

  if (display.length === 0) {
    return (
      <div className="mini-empty muted">
        ★ 종목 페이지에서 추가
      </div>
    );
  }

  return (
    <>
      {display.map((code) => {
        const meta = findByCode(code);
        if (!meta) return null;
        const tone = STATIC_PCT[code]?.tone ?? "neu";
        const val = STATIC_PCT[code]?.val ?? "—";
        return (
          <Link
            key={code}
            href={`/stock/${code}`}
            className="mini-row mini-row-link"
          >
            <span className="name">{meta.name}</span>
            <span className={`val ${tone}`}>{val}</span>
          </Link>
        );
      })}
      {codes.length > MAX && (
        <Link href="/watchlist" className="mini-more muted">
          외 {codes.length - MAX}종목 →
        </Link>
      )}
    </>
  );
}
