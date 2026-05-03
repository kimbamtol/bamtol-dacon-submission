"use client";

/**
 * 종목 자동완성 검색 — Phase 1 (ADR-006).
 *
 * 동작:
 *   - 입력 → 디바운스 50ms → searchStocks(q, 8)
 *   - 키보드: ↑/↓ 선택, Enter 선택 종목으로 이동, Esc 드롭다운 닫기
 *   - 마우스 클릭으로도 선택 가능
 *   - 외부 클릭 시 드롭다운 닫힘
 *
 * 헤더 일체형 (`.app-header` 안에 배치). 다른 페이지의 헤더에서도 재사용.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { searchStocks, type SearchHit } from "@/lib/universe/search";

const DEBOUNCE_MS = 50;
const PLACEHOLDER = "종목·코드·별칭으로 검색 — 예: 삼성, 005930, sk하닉";

export function StockSearch({
  initialQuery = "",
  autoFocus = false,
}: {
  initialQuery?: string;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(input), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [input]);

  const hits = useMemo<SearchHit[]>(() => searchStocks(debounced, 8), [debounced]);

  // 외부 클릭 → 닫기
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!dropRef.current || !inputRef.current) return;
      if (
        dropRef.current.contains(e.target as Node) ||
        inputRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const go = useCallback(
    (code: string) => {
      setOpen(false);
      router.push(`/stock/${code}`);
    },
    [router],
  );

  const onKey = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!open) setOpen(true);
        setActive((i) => Math.min(i + 1, Math.max(0, hits.length - 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (hits.length > 0) go(hits[Math.min(active, hits.length - 1)].entry.code);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    },
    [active, hits, open, go],
  );

  return (
    <div className="stock-search-wrap">
      <input
        ref={inputRef}
        type="text"
        className="search-bar stock-search-input"
        placeholder={PLACEHOLDER}
        value={input}
        autoFocus={autoFocus}
        onChange={(e) => {
          setInput(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(input.trim().length > 0)}
        onKeyDown={onKey}
        maxLength={64}
        aria-label="종목 검색"
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
      />
      {open && hits.length > 0 ? (
        <div className="stock-search-drop" ref={dropRef} role="listbox">
          {hits.map((h, i) => (
            <Link
              key={h.entry.code}
              href={`/stock/${h.entry.code}`}
              className={`stock-search-item${i === active ? " active" : ""}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => setOpen(false)}
            >
              <span className="ssi-code">{h.entry.code}</span>
              <span className="ssi-name">{h.entry.name}</span>
              <span className="ssi-sector">{h.entry.sector}</span>
              <span className={`ssi-market m-${h.entry.market.toLowerCase()}`}>
                {h.entry.market}
              </span>
            </Link>
          ))}
          <div className="stock-search-foot">
            ↑↓ 이동 · Enter 선택 · Esc 닫기 · {hits.length}건
          </div>
        </div>
      ) : open && debounced.trim() ? (
        <div className="stock-search-drop empty" ref={dropRef}>
          <div className="stock-search-empty">
            “{debounced.trim()}” 매칭 종목이 한국 50 universe에 없습니다. 미국·코인 종목은 /market 또는 /explore 4탭에서 직접 클릭하세요.
          </div>
          <a className="stock-search-cta" href="/market">
            /market 4탭(한국·미국·코인) 둘러보기 →
          </a>
        </div>
      ) : null}
    </div>
  );
}
