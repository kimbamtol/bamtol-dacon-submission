"use client";

/**
 * WatchlistButton — 종목 페이지의 ★ 토글 버튼 (R3-14).
 */

import { toggleWatch, useEnsureSeed, useWatchlist } from "@/lib/watchlist/store";

type Props = { code: string; name: string };

export function WatchlistButton({ code, name }: Props) {
  useEnsureSeed();
  const { codes } = useWatchlist();
  const isOn = codes.includes(code);
  return (
    <button
      type="button"
      className={`watchlist-btn${isOn ? " watchlist-btn-on" : ""}`}
      aria-pressed={isOn}
      title={isOn ? `${name} 워치리스트 해제` : `${name} 워치리스트 추가`}
      onClick={() => toggleWatch(code)}
    >
      <span className="watchlist-star" aria-hidden>
        {isOn ? "★" : "☆"}
      </span>
      <span className="watchlist-label">
        {isOn ? "워치리스트 추가됨" : "워치리스트 추가"}
      </span>
    </button>
  );
}
