# ADR-008 — 자산군 어댑터 PoC (Skills.md 범용성)

- 일자: 2026-04-29
- 상태: 채택 (#20.17)
- 평가 매핑: 평가 항목 1 "범용성" (25점) 직타.

## 컨텍스트

대회 평가 5항목 중 "범용성 25점"이 ADR-003 (50종목 universe 한정)과 정면 충돌.
Codex Round 1 권고: 한국 외 자산군 어댑터 인터페이스 + 샘플 1건이 가장 임팩트 큰 선택.

기존 데이터 접근은 KIS API → TimescaleDB → snapshot 폴백으로 한국 주식에 강하게
결합되어 있었음. 다른 자산군(미국 주식/환율/펀드)에 적용하려면 데이터 접근 코드를
모두 다시 짜야 했음.

## 결정

**`DataAdapter` 인터페이스를 단일 진실원으로**, 자산군별 구현체를 plug-in.

```ts
// lib/data/adapters/types.ts
export type DataAdapter = {
  id: AdapterId;
  displayName: string;          // 한글 표기
  currency: "KRW" | "USD";       // currency layer (Codex R1)
  currencySymbol: string;
  timezone: string;              // IANA TZ
  tradingCalendar: string;       // XKRX / XNYS / XNAS / FX24
  priceAdjustment: "raw" | "adjusted";
  defaultBenchmark: { id: string; displayName: string };
  feeProfile: FeeProfile;        // 수수료 / 세금 / 슬리피지
  disclaimer: string;            // 출처 / 스냅샷 일자 / 라이선스
  listUniverse(): Promise<StockMeta[]>;
  getAvailableRange(): Promise<{ from: string | null; to: string | null }>;
  getDailyOhlcv(code, fromDate, toDate): Promise<DailyBar[]>;
  getBenchmarkBars(benchmarkId?): Promise<{ date; close }[]>;
};
```

**Codex Round 1 권고 메타 5건 모두 포함**:
1. `timezone` — IANA TZ ID
2. `tradingCalendar` — XKRX / XNYS / XNAS / FX24
3. `priceAdjustment` — raw / adjusted
4. `defaultBenchmark` — Beta/α 계산용
5. `feeProfile` — currency layer + commission/tax/slippage

## 구현 어댑터 3종

| ID | 통화 | 데이터 | 벤치마크 | 수수료 |
|---|---|---|---|---|
| `korea-equity` | KRW | KIS DB(50종목) + snapshot 폴백 | KOSPI / KOSDAQ | KIS 0.015% / 매도세 0.18% |
| `us-equity` | USD | 정적 CSV (yfinance 1.3.0 1Y, 5종목 + S&P 500) | S&P 500 | retail 0% + SEC fee 0.00229% |
| `fx` | USD | stub (universe 빈 배열) | DXY | 0 (미구현) |

## 통합 위치

- **`/api/backtest/run`**: `assetClass` 받아 어댑터 사용 (universe / OHLCV / fee / benchmark).
- **engine `BacktestRunRequest`**: `commission_rate / tax_rate / slippage_ticks` optional 추가
  (None=한국 default 유지 — backward-compatible).
- **`/backtesting`**: 자산군 select + currency 표기 + 가용 윈도우 datepicker min/max + disclaimer 노출.
- **`risk-metrics`**: benchmark 라벨 string으로 풀어 "S&P 500" 수용.

## 미국 주식 정적 CSV

`web/data/samples/us/{AAPL,MSFT,GOOGL,AMZN,META,SPX}.csv` (각 275 bars, 1Y).
- 출처: Yahoo Finance via yfinance 1.3.0 (2026-04-29 다운로드)
- 가격: split/dividend adjusted
- 라이선스: Yahoo Finance ToS
- 외부 API 의존 X — 시연 안정성 우선

다운로드 스크립트: `web/data/samples/us/fetch.py`

## E2E 검증

| 자산군 | 종목 | 기간 | 자본 | baseline | strategy | 벤치 |
|---|---|---|---|---|---|---|
| US AAPL | RSI(14, 30) | 2025-04 ~ 2026-04 (268 bars) | $100,000 | +21.97% | -18.05% (5 trades) | S&P 500 (β=0.25) |
| 한국 005930 | Stoch(14, 20) | 2025-04 ~ 2026-04 | ₩100M | +301.34% | +44.77% | KOSPI (β=0.21) |

## 영향 / 한계

- **장점**: 한국 외 자산군이 즉시 백테스트 가능. Skills.md 분석 규칙은 자산군 무관 (RSI/MA 같은 기술적 지표 기준이라).
- **한계 (시연용 PoC)**: US 5종목만, FX 미구현, 데이터 시점 정적 스냅샷.
- **확장 경로**: KIS 해외주식 모듈 / Polygon API / Bloomberg API 등으로 어댑터 교체.

## 관련 ADR

- ADR-003: 50종목 universe 한정 (한국주식 어댑터의 한계지만 본 ADR로 우회).
- ADR-007: StockNote engine 통합 (engine은 자산군-agnostic, currency layer 추가로 미국 데이터도 동작).

---

문서 산출물: TODO ⑤ A (Skills.md 패키징)에서 `skills/03-viz-selection.md` /
`skills/05-report-flow.md`에 자산군 매핑 참조.
