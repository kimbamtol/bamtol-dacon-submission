/**
 * DataAdapter — 자산군 추상화 (ADR-008 PoC).
 *
 * 한국 주식 외에도 미국 주식, 환율, 채권 등 데이터 스키마를
 * 동일 인터페이스로 노출해 Skills.md / 백테스트 엔진을 자산군-agnostic하게 한다.
 *
 * Codex Round 1 권고 메타:
 *   - timezone, tradingCalendar, priceAdjustment, defaultBenchmark, fee/tax profile
 *   - currency layer (KRW/USD 혼용 방지)
 *
 * 평가 항목 1 "범용성"(25점) 직타.
 */

export type AdapterId = "korea-equity" | "us-equity" | "fx";

export type DailyBar = {
  /** YYYY-MM-DD (현지 시장 시간 기준 거래일). */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type StockMeta = {
  /** 종목 식별자 (한국=6자리, 미국=ticker 대문자). */
  code: string;
  name: string;
  sector: string;
  /** 시장 (KOSPI/KOSDAQ/NASDAQ/NYSE/...). */
  market: string;
  aliases: readonly string[];
};

/**
 * 자산군별 수수료/세금 프로파일. engine BacktestConfig로 그대로 전달.
 * 비율 (예: 0.00015 = 0.015%).
 */
export type FeeProfile = {
  /** 매수·매도 양방향 수수료. */
  commissionRate: number;
  /** 매도세. */
  taxRate: number;
  /** 슬리피지 틱 (engine BacktestConfig.slippage_ticks). */
  slippageTicks: number;
  /** 사용자 표기용 설명 (예: "한국 KIS 0.015% / 0.18% 매도세"). */
  label: string;
};

export type DataAdapter = {
  /** 어댑터 식별자. */
  id: AdapterId;
  /** UI 표기 한글명. */
  displayName: string;
  /** 통화 (ISO 4217 코드). 모든 가격/자본/메트릭이 이 통화로 표기. */
  currency: "KRW" | "USD";
  /** 통화 심볼 (KPI 표기용). */
  currencySymbol: string;
  /** 시장 시간대 (IANA TZ ID). 거래일 정규화에 사용. */
  timezone: string;
  /** 거래 캘린더 식별자 (XKRX, XNYS, XNAS, ...). 휴장일 처리에 사용. */
  tradingCalendar: string;
  /** 가격 조정 정책 (raw / adjusted-split / adjusted-split-and-dividend). */
  priceAdjustment: "raw" | "adjusted";
  /** 기본 벤치마크 (Beta/α 계산용). */
  defaultBenchmark: { id: string; displayName: string };
  /** 수수료/세금/슬리피지 프로파일. */
  feeProfile: FeeProfile;
  /** 시연용 면책 (출처/스냅샷 일자/한계). */
  disclaimer: string;

  /** universe 종목 리스트. */
  listUniverse(): Promise<StockMeta[]>;
  /**
   * 자산군 데이터 가용 기간. 한국주식은 KIS ETL 적재 범위, 미국주식은 정적 CSV 윈도우.
   * UI form의 datepicker min/max에 사용. universe 전체에서 가장 넓은 범위.
   */
  getAvailableRange(): Promise<{ from: string | null; to: string | null }>;
  /** 단일 종목의 일봉. ISO 날짜 윈도우 (포함). */
  getDailyOhlcv(code: string, fromDate: string, toDate: string): Promise<DailyBar[]>;
  /**
   * 벤치마크 일봉. benchmarkId 지정 안 하면 defaultBenchmark.id 사용.
   * 형식 = `[{date, close}]`. lib/backtest/risk-metrics 호환.
   */
  getBenchmarkBars(benchmarkId?: string): Promise<{ date: string; close: number }[]>;
};

/** 자산군별 시연용 종목 검색 (universe 내 부분 일치). 어댑터 helper. */
export function searchInUniverse(
  universe: StockMeta[],
  query: string,
  limit = 10,
): StockMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return universe.slice(0, limit);
  return universe
    .filter(
      (u) =>
        u.code.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.aliases.some((a) => a.toLowerCase().includes(q)),
    )
    .slice(0, limit);
}
