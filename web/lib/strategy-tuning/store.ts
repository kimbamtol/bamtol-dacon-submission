/**
 * 사용자 정의 전략 — localStorage 영속 store. useSyncExternalStore 패턴.
 *
 * key: dacon:custom-strategies:v1
 * 값: CustomStrategy[] (정규화된 def + 이름 + createdAt)
 */

"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  MAX_CUSTOM_STRATEGIES,
  type CustomStrategy,
  type CustomStrategyDef,
} from "./spec";
import { customKey, describeDef, normalizeDef } from "./lookup";

const STORAGE_KEY = "dacon:custom-strategies:v1";
// SEED_KEY 버전: default 조합이 바뀌면 bump (기존 시드 사용자 영향 없음 — existing.length>0면 skip).
// v1: RSI + 골든크로스 (golden_cross 200 warmup으로 trades 0 위험)
// v2: RSI + 스토캐스틱 (둘 다 단기, 시연 매매 활발)
// v4 (Cycle 16 정정): existing이 있어도 누락된 default seed를 추가하는 "merge" 방식.
// v2 사용자(RSI+스토캐스틱 2개)도 v4 진입 시 골든크로스 등을 합쳐 5개 이상 보유.
// customKey 기준 duplicate 검사 — 사용자가 직접 만든 동일 spec 전략은 보존.
const SEED_KEY = "dacon:custom-strategies:seeded:v4";

const listeners = new Set<() => void>();

// useSyncExternalStore는 snapshot이 referentially stable 해야 한다 (변경 없을 때
// 같은 array reference). 매번 새 array를 반환하면 React가 무한 rerender로 판단해
// "Maximum update depth exceeded" (React #185)가 터진다.
const EMPTY: CustomStrategy[] = [];
let cachedRaw: string | null | undefined = undefined;
let cachedSnapshot: CustomStrategy[] = EMPTY;

function emit() {
  // localStorage 변경을 emit하기 전에 cache를 invalidate.
  // 다음 getSnapshot 호출 시 다시 읽고 새 reference를 잡는다.
  cachedRaw = undefined;
  for (const l of listeners) l();
}

function read(): CustomStrategy[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return EMPTY;
    const filtered = parsed.filter(isValidStrategy);
    return filtered.length === 0 ? EMPTY : filtered;
  } catch {
    return EMPTY;
  }
}

function write(list: CustomStrategy[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // private mode etc. — silent
  }
  emit();
}

function isValidStrategy(v: unknown): v is CustomStrategy {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.name === "string" &&
    typeof o.createdAt === "number" &&
    typeof o.def === "object"
  );
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function getSnapshot(): CustomStrategy[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) return cachedSnapshot;
  cachedRaw = raw;
  cachedSnapshot = read();
  return cachedSnapshot;
}

function getServerSnapshot(): CustomStrategy[] {
  return EMPTY;
}

/**
 * 첫 방문자 (localStorage 비어 있음)에게 기본 전략 2개를 자동 시드.
 *
 * /backtesting 시연 동선이 "내 전략 0개 → 전략 비교에서 만들기 → 다시 백테스팅"
 * 으로 끊기는 UX 문제 해결 (Codex Round 1 Q5).
 *
 * SEED_KEY로 1회만 실행 — 사용자가 의도적으로 모두 삭제한 뒤엔 재시드하지 않는다.
 * MAX_CUSTOM_STRATEGIES=3 이므로 2개 시드 → 사용자는 1개 추가 여유.
 */
function seedDefaultsIfNeeded(): void {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(SEED_KEY)) return;
    const existing = read();
    // v4 merge: existing이 있어도 누락된 default를 추가. customKey 기준 duplicate skip.
    {
      const now = Date.now();
      const defaults: CustomStrategy[] = [
        {
          id: `cs_seed_${now.toString(36)}_rsi14`,
          name: "RSI 과매도 (14/30)",
          def: {
            kind: "single",
            spec: {
              base: "rsi_reversal",
              params: { rsi_period: 14, oversold: 30 },
            },
          },
          createdAt: now,
        },
        {
          id: `cs_seed_${now.toString(36)}_rsi7`,
          name: "RSI 빠른 진입 (7/25)",
          def: {
            kind: "single",
            spec: {
              base: "rsi_reversal",
              params: { rsi_period: 7, oversold: 25 },
            },
          },
          createdAt: now + 1,
        },
        {
          id: `cs_seed_${now.toString(36)}_stoch`,
          name: "스토캐스틱 과매도 (14/20)",
          def: {
            kind: "single",
            spec: {
              base: "stochastic",
              params: { stoch_period: 14, oversold: 20 },
            },
          },
          createdAt: now + 2,
        },
        {
          id: `cs_seed_${now.toString(36)}_gc50`,
          name: "골든크로스 (50/200)",
          def: {
            kind: "single",
            spec: {
              base: "golden_cross",
              params: { fast_period: 50, slow_period: 200 },
            },
          },
          createdAt: now + 3,
        },
        {
          id: `cs_seed_${now.toString(36)}_gc20`,
          name: "골든크로스 빠름 (20/100)",
          def: {
            kind: "single",
            spec: {
              base: "golden_cross",
              params: { fast_period: 20, slow_period: 100 },
            },
          },
          createdAt: now + 4,
        },
      ];
      // existing의 customKey 집합
      const existingKeys = new Set(existing.map((s) => customKey(s.def)));
      // 기본 5개 중 existing에 없는 것만 append
      const toAdd = defaults.filter((d) => !existingKeys.has(customKey(d.def)));
      if (toAdd.length > 0) {
        const merged = [...existing, ...toAdd];
        write(merged);
      }
    }
    window.localStorage.setItem(SEED_KEY, "1");
  } catch {
    // private mode etc. — silent
  }
}

export function useCustomStrategies(): CustomStrategy[] {
  // mount 시 1회 시드 시도. write가 emit을 호출하므로 hook이 즉시 새 snapshot 받음.
  useEffect(() => {
    seedDefaultsIfNeeded();
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export type AddResult =
  | { ok: true; strategy: CustomStrategy }
  | { ok: false; reason: "max_reached" | "duplicate" };

export function addCustomStrategy(
  def: CustomStrategyDef,
  customName?: string,
): AddResult {
  const list = read();
  if (list.length >= MAX_CUSTOM_STRATEGIES) {
    return { ok: false, reason: "max_reached" };
  }
  const normalized = normalizeDef(def);
  const k = customKey(normalized);
  // 동일 key 중복 차단
  for (const s of list) {
    if (customKey(s.def) === k) {
      return { ok: false, reason: "duplicate" };
    }
  }
  const strat: CustomStrategy = {
    id: `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: (customName?.trim() || describeDef(normalized)).slice(0, 40),
    def: normalized,
    createdAt: Date.now(),
  };
  write([...list, strat]);
  return { ok: true, strategy: strat };
}

export function removeCustomStrategy(id: string): void {
  write(read().filter((s) => s.id !== id));
}

export function renameCustomStrategy(id: string, name: string): void {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return;
  write(read().map((s) => (s.id === id ? { ...s, name: trimmed } : s)));
}

export function clearCustomStrategies(): void {
  write([]);
}
