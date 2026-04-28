/**
 * 워치리스트 — localStorage 기반 즐겨찾기 (R3-14).
 *
 * 키: "watchlist-codes" (string[] of 6-digit ticker codes).
 * 첫 마운트 시 값이 없으면 SEED를 자동 적재(사용자 결정 B=a + 기본 5종목).
 *
 * 컴포넌트는 React 훅 `useWatchlist`로 구독 — storage 이벤트 + custom event 'watchlist:change'.
 */

import { useEffect, useSyncExternalStore } from "react";
import { findByCode } from "@/lib/routing/universe";

const KEY = "watchlist-codes";
const EVT = "watchlist:change";

/** 기본 시드 5종목. 미구현 universe 코드는 자동 제외. */
export const SEED_CODES: readonly string[] = [
  "005930", // 삼성전자
  "000660", // SK하이닉스
  "035420", // NAVER
  "035720", // 카카오
  "042700", // 한미반도체
];

function readRaw(): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw == null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((x): x is string => typeof x === "string" && /^\d{6}$/.test(x))
      .filter((c) => findByCode(c) !== null);
  } catch {
    return null;
  }
}

function writeRaw(codes: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(codes));
  } catch {
    // ignore quota
  }
  window.dispatchEvent(new CustomEvent(EVT));
}

/** 현재 워치리스트(코드 배열). SSR/첫 렌더에는 빈 배열 — hydration 후 로드. */
export function getWatchlist(): string[] {
  const cur = readRaw();
  if (cur !== null) return cur;
  // 첫 진입 시 시드 적재
  const seed = SEED_CODES.filter((c) => findByCode(c) !== null);
  writeRaw([...seed]);
  return [...seed];
}

export function isWatched(code: string): boolean {
  return readRaw()?.includes(code) ?? false;
}

export function toggleWatch(code: string): boolean {
  const cur = readRaw() ?? [...SEED_CODES.filter((c) => findByCode(c) !== null)];
  const idx = cur.indexOf(code);
  let next: string[];
  let nowOn: boolean;
  if (idx >= 0) {
    next = cur.filter((c) => c !== code);
    nowOn = false;
  } else {
    next = [...cur, code];
    nowOn = true;
  }
  writeRaw(next);
  return nowOn;
}

export function removeWatch(code: string): void {
  const cur = readRaw();
  if (!cur) return;
  writeRaw(cur.filter((c) => c !== code));
}

/** 추가 (이미 있으면 noop). */
export function addWatch(code: string): void {
  const cur = readRaw() ?? [...SEED_CODES.filter((c) => findByCode(c) !== null)];
  if (cur.includes(code)) return;
  writeRaw([...cur, code]);
}

/** 모두 제거. */
export function clearWatch(): void {
  writeRaw([]);
}

/** React 훅 — 컴포넌트가 워치리스트 코드 목록을 구독한다. */
export function useWatchlist(): { codes: string[]; hydrated: boolean } {
  const codes = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  // hydrated 플래그: 첫 렌더는 빈 배열(SSR/CSR 동일). useEffect 후 실 데이터로 교체.
  // 이 훅은 자동으로 클라이언트 mount 후 갱신되므로 별도 hydrated 상태가 필요 없지만,
  // UX(예: "0종목" 깜빡임 방지)를 위해 별도 노출.
  return { codes, hydrated: typeof window !== "undefined" };
}

/** 컴포넌트가 mount 시 시드 보장. layout 어디든 한 번 호출하면 됨. */
export function useEnsureSeed(): void {
  useEffect(() => {
    if (readRaw() === null) {
      const seed = SEED_CODES.filter((c) => findByCode(c) !== null);
      writeRaw([...seed]);
    }
  }, []);
}

let cachedSnapshot: string[] = [];
let cachedKey = "";

function snapshot(): string[] {
  const raw = readRaw();
  if (raw === null) {
    // 시드는 mount 후 별도 effect에서 채움. snapshot은 동기적이라 여기서 write 금지.
    if (cachedKey !== "__empty__") {
      cachedSnapshot = [];
      cachedKey = "__empty__";
    }
    return cachedSnapshot;
  }
  const key = raw.join(",");
  if (cachedKey !== key) {
    cachedSnapshot = raw;
    cachedKey = key;
  }
  return cachedSnapshot;
}

function serverSnapshot(): string[] {
  return cachedSnapshot;
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) callback();
  };
  const onCustom = () => callback();
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVT, onCustom);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVT, onCustom);
  };
}
