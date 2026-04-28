/**
 * Snapshot — 50종목 OHLCV + KOSPI/KOSDAQ 지수의 server-side 캐시.
 *
 * 모듈 로드 시 1회 합성 (synthetic.ts) 후 메모리 보관. period 코드별 슬라이싱 헬퍼 제공.
 *
 * Server-only — `lib/data/snapshot.ts`는 클라이언트 번들에 들어가면 안 됨.
 * Next.js 16 App Router에서는 API route handler / server component에서만 import.
 */

// SERVER-ONLY: 본 모듈은 server (route handler / server component) 에서만 호출.
// `lib/data/synthetic`이 50종목·252일 OHLCV를 메모리 보관하므로 클라이언트 번들에
// 들어가면 안 된다. 시연 단계라 `server-only` 패키지 강제 가드는 미설치 — 주석으로만.

import {
  generateMarketIndex,
  generateUniverseOhlcv,
  type OhlcvBar,
} from "./synthetic";
import type { Period } from "../routing/types";

const TOTAL_DAYS = 252;

/** ANALYSIS.md §0 거래일 환산. */
const PERIOD_DAYS: Record<Exclude<Period, "ALL">, number> = {
  "1W": 5,
  "1M": 22,
  "30D": 30,
  "3M": 66,
  "1Y": 252,
};

let UNIVERSE_CACHE: Map<string, OhlcvBar[]> | null = null;
let MARKET_CACHE: { kospi: OhlcvBar[]; kosdaq: OhlcvBar[] } | null = null;

function ensure(): {
  universe: Map<string, OhlcvBar[]>;
  market: { kospi: OhlcvBar[]; kosdaq: OhlcvBar[] };
} {
  if (!UNIVERSE_CACHE) {
    UNIVERSE_CACHE = generateUniverseOhlcv(TOTAL_DAYS);
    MARKET_CACHE = generateMarketIndex(UNIVERSE_CACHE);
  }
  return { universe: UNIVERSE_CACHE, market: MARKET_CACHE! };
}

/** period 코드 → 거래일 수. ALL은 전체. */
export function periodDays(period: Period | null | undefined): number {
  if (!period || period === "ALL") return TOTAL_DAYS;
  return PERIOD_DAYS[period];
}

/** 단일 ticker의 OHLCV — 마지막 N 거래일 (period 기준). */
export function getOhlcvSlice(ticker: string, period: Period | null): OhlcvBar[] | null {
  const { universe } = ensure();
  const bars = universe.get(ticker);
  if (!bars) return null;
  const n = periodDays(period);
  return bars.slice(-n);
}

/** 다중 ticker — 각각 슬라이스. universe 외는 result에 빠짐. */
export function getOhlcvSliceMany(
  tickers: readonly string[],
  period: Period | null,
): Map<string, OhlcvBar[]> {
  const out = new Map<string, OhlcvBar[]>();
  for (const t of tickers) {
    const bars = getOhlcvSlice(t, period);
    if (bars) out.set(t, bars);
  }
  return out;
}

/** universe 전체 — 50종목 슬라이스. */
export function getOhlcvAll(period: Period | null): Map<string, OhlcvBar[]> {
  const { universe } = ensure();
  const n = periodDays(period);
  const out = new Map<string, OhlcvBar[]>();
  for (const [t, bars] of universe) {
    out.set(t, bars.slice(-n));
  }
  return out;
}

/** KOSPI/KOSDAQ 지수 슬라이스. */
export function getMarketIndexSlice(period: Period | null): {
  kospi: OhlcvBar[];
  kosdaq: OhlcvBar[];
} {
  const { market } = ensure();
  const n = periodDays(period);
  return {
    kospi: market.kospi.slice(-n),
    kosdaq: market.kosdaq.slice(-n),
  };
}

/** close 시리즈만 추출 — metric 함수의 표준 입력 형식. */
export function closesOf(bars: readonly OhlcvBar[]): number[] {
  return bars.map((b) => b.close);
}
