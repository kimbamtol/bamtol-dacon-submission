# Skills.md — 주식하는 밤톨이

**투자 데이터를 일관된 기준으로 시각화하는 범용 분석 시스템.**
한국 주식(KOSPI/KOSDAQ) + 미국 주식(NASDAQ 5종목 PoC) + AI 코파일럿.

---

## 평가 sub-기준 ↔ 본 Skills 패키지 매핑

| 평가 항목 2 sub-기준 | 본 패키지 위치 | 한 줄 요약 |
|---|---|---|
| **분석 규칙 명확성** | [01-analysis-rules.md](./01-analysis-rules.md) + [02-metric-definitions.md](./02-metric-definitions.md) | 시그널 룰 카탈로그 + 메트릭 공식표 |
| **시각화 기준** | [03-viz-selection.md](./03-viz-selection.md) | 데이터 형태 → 차트 결정 트리 |
| **인사이트 생성 규칙** | [04-insight-triggers.md](./04-insight-triggers.md) + [05-report-flow.md](./05-report-flow.md) | 면책 트리거 17종 · 4 액션 분류기 · 페이지별 리포트 흐름 |

---

## 본 패키지 5 카테고리

1. **[01-analysis-rules.md](./01-analysis-rules.md)** — 데이터 → 시그널 변환 규칙
   - 보조지표 시리즈 (RSI / MACD / BB / MA / Stochastic)
   - 백테스트 preset 10종 (engine)
   - 사용자 정의 전략 빌더 (RSI / Stoch / GoldenCross + AND/OR combo)
   - 자동 탐지 4 룰 (RSI 과매도 / 거래량 폭증 / 30일 신저점 / 시장 괴리)
2. **[02-metric-definitions.md](./02-metric-definitions.md)** — 지표 계산 규칙
   - 성과 메트릭 13종 (StockNote engine)
   - 리스크 메트릭 4종 (VaR 95/99 / Beta / 시장보정 α)
   - 모든 공식 + 단위 + 데이터 출처
3. **[03-viz-selection.md](./03-viz-selection.md)** — 시각화 결정 기준
   - 데이터 형태 → 차트 종류 결정 트리
   - 페이지별 시각화 매핑 (7 페이지)
   - 색상·라벨·단위 정책
4. **[04-insight-triggers.md](./04-insight-triggers.md)** — 인사이트 생성 규칙
   - 면책 트리거 17종
   - AI 액션 분류기 4종 (chart_action / widget_append / analysis_request / no_action)
   - 알럿 → 종목 페이지 자동 prompt draft 4종
5. **[05-report-flow.md](./05-report-flow.md)** — 리포트 구성 흐름
   - 페이지별 진입 → 결과 흐름 (7 페이지)
   - 시연 동선 시나리오 3건
   - 자산군별 분기 처리

---

## 핵심 설계 결정 (ADR 인덱스)

| ADR | 제목 | 영향 | 본 패키지 수록 |
|---|---|---|---|
| 001 | 구조4 — AI 재조립 대시보드 (superseded) | /my 잔존 | — |
| 003 | 50종목 universe 한정 | 한국주식 어댑터 | — |
| **005** | **Skills 묶음 zip 제출** | 본 패키지 메타 | **부록 ①** |
| **006** | **Koyfin × AI 코파일럿 (현재 컨셉)** | 7 페이지 구조 | **부록 ②** |
| 007 | 백테스트 통합 (StockNote engine) | /strategies + /backtesting | — |
| **008** | **자산군 어댑터 PoC (한국 + 미국 + FX)** | **본 패키지 범용성 핵심** | **부록 ③** |
| **009** | **멀티마켓 시각화 universe 확장** | 분석/표시 universe 분리 | **부록 ④** |

→ 자세한 어댑터 설계는 [본 패키지 부록 A](./Skills.md#부록-a--자산군-어댑터-아키텍처) 참조.
→ 핵심 ADR 4건(005/006/008/009) 전문은 본 PDF 후반부 부록 ①~④에 첨부.

---

## 부록 A — 자산군 어댑터 아키텍처

**평가 항목 1 "범용성" (25점) 직타 — Skills.md 분석 규칙이 다른 자산군에도 적용 가능함을 증명.**

### 단일 인터페이스 `DataAdapter`

```ts
type DataAdapter = {
  id: AdapterId;                 // korea-equity / us-equity / fx
  displayName: string;            // "한국 주식 (KOSPI/KOSDAQ)"
  currency: "KRW" | "USD";        // currency layer
  currencySymbol: string;         // ₩ / $
  timezone: string;               // Asia/Seoul / America/New_York
  tradingCalendar: string;        // XKRX / XNYS / XNAS / FX24
  priceAdjustment: "raw" | "adjusted";
  defaultBenchmark: { id; displayName };  // KOSPI / S&P 500
  feeProfile: { commissionRate; taxRate; slippageTicks; label };
  disclaimer: string;             // 데이터 출처 / 라이선스
  listUniverse(): Promise<StockMeta[]>;
  getAvailableRange(): Promise<{ from; to }>;
  getDailyOhlcv(code, from, to): Promise<DailyBar[]>;
  getBenchmarkBars(benchmarkId?): Promise<{ date; close }[]>;
};
```

### 구현 어댑터 3종

| 어댑터 | 통화 | 데이터 출처 | universe | 벤치마크 | 수수료/세금 |
|---|---|---|---|---|---|
| **`korea-equity`** | KRW | KIS API → TimescaleDB | 50종목 | KOSPI / KOSDAQ | 0.015% / 0.18% |
| **`us-equity`** | USD | yfinance 정적 CSV (1Y) | AAPL/MSFT/GOOGL/AMZN/META | S&P 500 | 0% / SEC fee 0.00229% |
| `fx` | USD | (stub) | — | DXY | — |

### 동일 분석 규칙이 자산군 무관하게 작동

| 분석 규칙 | 한국 주식 (005930) | 미국 주식 (AAPL) |
|---|---|---|
| RSI(14) < 30 | ✓ 적용 | ✓ 적용 |
| MACD 골든크로스 | ✓ 적용 | ✓ 적용 |
| 30일 신저점 + 당일 음수 | ✓ 적용 | ✓ 적용 |
| Sharpe / MDD / VaR / Beta | ✓ vs KOSPI | ✓ vs S&P 500 |
| 자본 곡선 + B/S 마커 차트 | ✓ KRW 표기 | ✓ USD 표기 |

→ 어댑터 추가 시 코어 코드 변경 X. 1파일 + Skills 카탈로그 추가만.

---

## 산출물 구성

- 단일 진입점 `Skills.md` (본 파일) — 평가 매핑표 + ADR 인덱스 + 자산군 어댑터
- 5 카테고리 분리 파일 (`01~05`)
- 부록 ① ② ③ ④ — 핵심 설계 결정 ADR 전문
