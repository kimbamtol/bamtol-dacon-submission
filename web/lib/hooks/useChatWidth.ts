"use client";

/**
 * useChatSize — 채팅 패널 width + height 자유 resize (R3 Phase F5'').
 *
 * 적용 방식:
 *  - `document.body.style.setProperty('--chat-width', '${px}px')`
 *  - `document.body.style.setProperty('--chat-height', '${px}px')`
 *  - 5 페이지 grid + sticky aside가 둘 다 var 참조.
 *  - localStorage("chat-width-px", "chat-height-px") 영속.
 *  - width 280~900px / height 240px~viewport-32 clamp.
 *  - 기본: width 360px / height = viewport 50%.
 */

import { useCallback, useEffect, useRef, useState } from "react";

const KEY_W = "chat-width-px";
const KEY_H = "chat-height-px";
const DEFAULT_W = 360;
const MIN_W = 280;
const MAX_W = 900;
const MIN_H = 240;

function clampW(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_W;
  if (n < MIN_W) return MIN_W;
  if (n > MAX_W) return MAX_W;
  return Math.round(n);
}
function defaultHeight(): number {
  if (typeof window === "undefined") return 480;
  // 입력창이 항상 viewport 안에 보이도록 — 헤더(48) + 여백(32) = 80px 제외한 전체 높이 기본값.
  // 사용자가 resize한 값은 localStorage에 보존되어 우선 적용됨.
  return Math.max(MIN_H, window.innerHeight - 80);
}
function clampH(n: number): number {
  if (!Number.isFinite(n)) return defaultHeight();
  const max =
    typeof window !== "undefined" ? Math.max(MIN_H, window.innerHeight - 32) : 900;
  if (n < MIN_H) return MIN_H;
  if (n > max) return max;
  return Math.round(n);
}

function applyWidth(px: number): void {
  if (typeof document === "undefined") return;
  document.body.style.setProperty("--chat-width", `${px}px`);
}
function applyHeight(px: number): void {
  if (typeof document === "undefined") return;
  document.body.style.setProperty("--chat-height", `${px}px`);
}

/** Width 전용 (호환) — 기존 ChatWidthControls 가 사용. */
export function useChatWidth(): {
  width: number;
  hydrated: boolean;
  startDrag: (e: React.PointerEvent) => void;
  reset: () => void;
} {
  const all = useChatSize();
  return {
    width: all.width,
    hydrated: all.hydrated,
    startDrag: all.startDragX,
    reset: all.resetWidth,
  };
}

/** Width + Height 종합. */
export function useChatSize(): {
  width: number;
  height: number;
  hydrated: boolean;
  startDragX: (e: React.PointerEvent) => void;
  startDragY: (e: React.PointerEvent) => void;
  startDragXY: (e: React.PointerEvent) => void;
  resetWidth: () => void;
  resetHeight: () => void;
  resetAll: () => void;
} {
  const [width, setWidth] = useState<number>(DEFAULT_W);
  const [height, setHeight] = useState<number>(480);
  const [hydrated, setHydrated] = useState(false);
  const wRef = useRef<number>(DEFAULT_W);
  const hRef = useRef<number>(480);

  useEffect(() => {
    let initialW = DEFAULT_W;
    let initialH = defaultHeight();
    try {
      const w = Number(window.localStorage.getItem(KEY_W));
      if (Number.isFinite(w)) initialW = clampW(w);
      const h = Number(window.localStorage.getItem(KEY_H));
      if (Number.isFinite(h) && h > 0) initialH = clampH(h);
    } catch {
      // ignore
    }
    setWidth(initialW);
    setHeight(initialH);
    wRef.current = initialW;
    hRef.current = initialH;
    applyWidth(initialW);
    applyHeight(initialH);
    setHydrated(true);
  }, []);

  // 가로 드래그 (좌측 가장자리)
  const startDragX = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = wRef.current;
    const onMove = (ev: PointerEvent) => {
      const dx = startX - ev.clientX; // 좌측으로 드래그 = 너비 증가
      const next = clampW(startW + dx);
      wRef.current = next;
      applyWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const final = wRef.current;
      setWidth(final);
      try {
        window.localStorage.setItem(KEY_W, String(final));
      } catch {
        // ignore
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  // 세로 드래그 (하단 가장자리)
  const startDragY = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = hRef.current;
    const onMove = (ev: PointerEvent) => {
      const dy = ev.clientY - startY; // 아래로 드래그 = 높이 증가
      const next = clampH(startH + dy);
      hRef.current = next;
      applyHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const final = hRef.current;
      setHeight(final);
      try {
        window.localStorage.setItem(KEY_H, String(final));
      } catch {
        // ignore
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  // 좌하단 모서리 동시 드래그
  const startDragXY = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = wRef.current;
    const startH = hRef.current;
    const onMove = (ev: PointerEvent) => {
      const dx = startX - ev.clientX;
      const dy = ev.clientY - startY;
      const nW = clampW(startW + dx);
      const nH = clampH(startH + dy);
      wRef.current = nW;
      hRef.current = nH;
      applyWidth(nW);
      applyHeight(nH);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const fW = wRef.current;
      const fH = hRef.current;
      setWidth(fW);
      setHeight(fH);
      try {
        window.localStorage.setItem(KEY_W, String(fW));
        window.localStorage.setItem(KEY_H, String(fH));
      } catch {
        // ignore
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  const resetWidth = useCallback(() => {
    wRef.current = DEFAULT_W;
    setWidth(DEFAULT_W);
    applyWidth(DEFAULT_W);
    try {
      window.localStorage.setItem(KEY_W, String(DEFAULT_W));
    } catch {
      // ignore
    }
  }, []);

  const resetHeight = useCallback(() => {
    const h = defaultHeight();
    hRef.current = h;
    setHeight(h);
    applyHeight(h);
    try {
      window.localStorage.setItem(KEY_H, String(h));
    } catch {
      // ignore
    }
  }, []);

  const resetAll = useCallback(() => {
    resetWidth();
    resetHeight();
  }, [resetWidth, resetHeight]);

  return {
    width,
    height,
    hydrated,
    startDragX,
    startDragY,
    startDragXY,
    resetWidth,
    resetHeight,
    resetAll,
  };
}
