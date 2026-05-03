"use client";

/**
 * WatchlistButton — 종목 페이지의 ★ 토글 버튼 (R3-14).
 *
 * 워치리스트 store는 한국 6자리 코드만 유지(`/^\d{6}$/`). 멀티마켓 종목(US/Crypto)
 * 페이지에서는 별 버튼을 disable + 안내 — 거짓 약속 제거(#29).
 */

import { toggleWatch, useEnsureSeed, useWatchlist } from "@/lib/watchlist/store";

type Props = { code: string; name: string };

const KR_CODE = /^\d{6}$/;

export function WatchlistButton({ code, name }: Props) {
  useEnsureSeed();
  const { codes } = useWatchlist();
  const isKr = KR_CODE.test(code);
  const isOn = isKr && codes.includes(code);
  if (!isKr) {
    return (
      <button
        type="button"
        className="watchlist-btn watchlist-btn-disabled"
        aria-disabled
        title="워치리스트는 현재 한국 50 universe만 지원합니다"
        disabled
      >
        <span className="watchlist-star" aria-hidden>☆</span>
        <span className="watchlist-label">워치리스트 (한국 50 한정)</span>
      </button>
    );
  }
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
