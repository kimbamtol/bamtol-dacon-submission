/**
 * 합성 OHLCV 생성기 — 시연용 결정적 데이터.
 *
 * **정책 (ADR-004 / 핸드오프 §4)**:
 *   - 본 시스템은 2026-04-26 KIS 일봉 OHLCV **스냅샷** 기반.
 *   - MVP 단계에서는 실 데이터 수집 파이프라인이 별도 진행되므로, 동일한 universe·기간·
 *     일관된 상관·섹터 특성을 갖는 **합성 스냅샷**을 시드 고정으로 생성한다.
 *   - 같은 ticker·같은 거래일 → 항상 같은 가격 (재현 가능).
 *   - 섹터별 평균 수익률·변동성을 차별화하여 W2 히트맵·W4 산포도·findOutliers·
 *     getCorrelation 모두 시연 가능한 구조 형성.
 *
 * **단위**: 가격은 KRW (정수에 가까운 값으로 라운딩). 수익률은 일별 단순 수익률.
 */

import { UNIVERSE, type Sector } from "../routing/universe";

export type OhlcvBar = {
  date: string; // YYYY-MM-DD (거래일, 주말 skip)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

// ── 시드 PRNG ─────────────────────────────────────────
/** mulberry32 — 32-bit seed → [0, 1) uniform. JS 표준 Math.random은 비결정적. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller — uniform → standard normal (μ=0, σ=1). 두 uniform 소비. */
function boxMuller(rng: () => number): number {
  let u = rng();
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ── 거래일 캘린더 ──────────────────────────────────────
const SNAPSHOT_DATE = "2026-04-26";

/**
 * snapshotDate 로부터 거꾸로 N 거래일(평일)을 생성. 한국 공휴일은 단순화 — 평일만 거래.
 * 현실적 거래일은 252/년 ≈ 21/월로 충분히 근사. 휴장 정확성은 본 시연 범위 외.
 */
export function buildBusinessDays(
  count: number,
  snapshot: string = SNAPSHOT_DATE,
): string[] {
  const out: string[] = [];
  // snapshot 의 다음 날부터 역방향으로 평일만 채우고 reverse.
  const start = new Date(`${snapshot}T00:00:00Z`);
  const cursor = new Date(start.getTime());
  while (out.length < count) {
    const day = cursor.getUTCDay(); // 0=Sun, 6=Sat
    if (day !== 0 && day !== 6) {
      out.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return out.reverse();
}

// ── 섹터 파라미터 ─────────────────────────────────────
/**
 * 섹터별 일별 drift(평균)·sigma(변동성). 시연용으로 의도적 차이를 둔다:
 *   - 반도체·이차전지: 강세 + 변동성 중간
 *   - 바이오: 변동성 큼
 *   - 금융·소비재: 약세
 *   - 자동차·디스플레이·통신: 중립
 * 일별 단위 → 252거래일 누적이 각각 +/− 십수% 수준.
 */
const SECTOR_PARAMS: Record<Sector, { drift: number; sigma: number; basePrice: number }> = {
  반도체: { drift: 0.0008, sigma: 0.018, basePrice: 80_000 },
  이차전지: { drift: 0.0006, sigma: 0.022, basePrice: 200_000 },
  바이오: { drift: 0.0003, sigma: 0.028, basePrice: 150_000 },
  자동차: { drift: 0.0001, sigma: 0.016, basePrice: 90_000 },
  인터넷: { drift: -0.0002, sigma: 0.020, basePrice: 180_000 },
  금융: { drift: -0.0005, sigma: 0.014, basePrice: 50_000 },
  "에너지·화학": { drift: 0.0002, sigma: 0.019, basePrice: 110_000 },
  "철강·조선·기계": { drift: 0.0004, sigma: 0.024, basePrice: 70_000 },
  "통신·유틸리티": { drift: 0.0001, sigma: 0.011, basePrice: 40_000 },
  소비재: { drift: -0.0001, sigma: 0.013, basePrice: 80_000 },
  "엔터·게임": { drift: 0.0002, sigma: 0.025, basePrice: 60_000 },
  "디스플레이·가전": { drift: 0.0000, sigma: 0.018, basePrice: 95_000 },
};

// ── ticker → 시드 ──────────────────────────────────────
function tickerSeed(code: string, salt = 0): number {
  // KRX 6자리 코드를 32-bit hash로 변환
  let h = 0;
  for (let i = 0; i < code.length; i++) {
    h = ((h << 5) - h + code.charCodeAt(i)) | 0;
  }
  return (h ^ salt) >>> 0;
}

// ── 가격 시계열 생성 ───────────────────────────────────
/**
 * 단일 종목 OHLCV. 일별 수익률 ~ N(drift, sigma)로 close 시계열 생성.
 * OHLC는 close 주변 ±0.5σ 내 변동.
 */
export function generateTickerOhlcv(
  code: string,
  days: string[],
  params: { drift: number; sigma: number; basePrice: number },
): OhlcvBar[] {
  const rng = mulberry32(tickerSeed(code));
  const closes: number[] = [];
  // 1) 일별 수익률 샘플링 → cumulative price
  let price = params.basePrice;
  for (let i = 0; i < days.length; i++) {
    const z = boxMuller(rng);
    const r = params.drift + params.sigma * z;
    price = price * (1 + r);
    closes.push(price);
  }
  // 2) OHLC 채우기 (open은 전일 close, high/low는 close ± noise)
  const bars: OhlcvBar[] = [];
  for (let i = 0; i < days.length; i++) {
    const close = closes[i];
    const open = i === 0 ? close : closes[i - 1];
    const noise = params.sigma * 0.5;
    const u1 = rng();
    const u2 = rng();
    const high = Math.max(open, close) * (1 + u1 * noise);
    const low = Math.min(open, close) * (1 - u2 * noise);
    const volume = Math.round(1_000_000 + rng() * 4_000_000);
    bars.push({
      date: days[i],
      open: Math.round(open),
      high: Math.round(high),
      low: Math.round(low),
      close: Math.round(close),
      volume,
    });
  }
  return bars;
}

// ── 50종목 일괄 생성 ───────────────────────────────────
export function generateUniverseOhlcv(
  totalDays = 252,
): Map<string, OhlcvBar[]> {
  const days = buildBusinessDays(totalDays);
  const out = new Map<string, OhlcvBar[]>();
  for (const e of UNIVERSE) {
    out.set(e.code, generateTickerOhlcv(e.code, days, SECTOR_PARAMS[e.sector]));
  }
  return out;
}

// ── KOSPI · KOSDAQ 지수 (시총 가중 ≈ 동일 가중 단순화) ───
/**
 * 시연용 지수 — KOSPI/KOSDAQ 종목들의 close 평균 시계열로 단순 합성.
 * 정밀 지수 산정(자유유동주식 가중 등)은 시연 범위 외.
 */
export function generateMarketIndex(
  prices: Map<string, OhlcvBar[]>,
): { kospi: OhlcvBar[]; kosdaq: OhlcvBar[] } {
  const kospiCodes = UNIVERSE.filter((e) => e.market === "KOSPI").map((e) => e.code);
  const kosdaqCodes = UNIVERSE.filter((e) => e.market === "KOSDAQ").map((e) => e.code);
  const aggregate = (codes: string[]): OhlcvBar[] => {
    const sample = prices.get(codes[0]);
    if (!sample) throw new Error("missing prices");
    return sample.map((_, i) => {
      let sumClose = 0;
      let sumOpen = 0;
      let sumHigh = 0;
      let sumLow = 0;
      let sumVol = 0;
      for (const c of codes) {
        const bar = prices.get(c)![i];
        sumClose += bar.close;
        sumOpen += bar.open;
        sumHigh += bar.high;
        sumLow += bar.low;
        sumVol += bar.volume;
      }
      const n = codes.length;
      return {
        date: sample[i].date,
        open: sumOpen / n,
        high: sumHigh / n,
        low: sumLow / n,
        close: sumClose / n,
        volume: Math.round(sumVol / n),
      };
    });
  };
  return {
    kospi: aggregate(kospiCodes),
    kosdaq: aggregate(kosdaqCodes),
  };
}
