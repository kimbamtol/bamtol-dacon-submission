# 03 — 시각화 선택 기준

데이터 형태 → 차트 종류 결정의 단일 진실원.

---

## A. 데이터 형태 → 차트 결정 트리

| 데이터 형태 | 권장 차트 | 라이브러리 | 사용 위치 |
|---|---|---|---|
| **OHLCV (단일 종목, 시계열)** | 캔들 차트 | lightweight-charts v5 | /stock/[code] |
| **시계열 단일 값 (close, equity)** | 라인 차트 (단일 또는 멀티) | lightweight-charts v5 | /backtesting, /strategies |
| **시계열 단일 값 + 거래 시점** | 라인 + B/S 마커 (▲▼) | createSeriesMarkers | /backtesting, /strategies |
| **두 시계열 비교 (전략 vs 기준선)** | 라인 2개 (실선+점선) | lwc v5 paneIndex | /backtesting pane 1 |
| **N×N 상관관계 매트릭스** | SVG 셀 히트맵 | 자체 SVG | /market COR 카드 |
| **분포 (returns, etc.)** | 히스토그램 | (미구현) | 향후 |
| **카테고리 비교 (섹터별, 종목별)** | 표 + 색상 인디케이터 | HTML grid | /market W2, /watchlist |
| **단일 KPI** | 큰 숫자 카드 + 색상 (pos/neg) | HTML | /backtesting bt-cmp-* |
| **다중 KPI 비교 (baseline vs strategy)** | 3-column 박스 + alpha 강조 | HTML grid | /backtesting CMP 카드 |
| **이벤트 알럿 (룰별 그룹)** | 4-column 카드 + 종목 row | HTML | /market ALR 카드 |

---

## B. 페이지별 시각화 매핑

| 페이지 | 위젯 | 데이터 형태 | 차트 |
|---|---|---|---|
| **`/market`** | 시장 지수 (W1) | 시계열 close | KOSPI/KOSDAQ 라인 차트 |
| | 종목 등락 표 (W2) | 카테고리 + 등락률 | 표 + 색상 |
| | 상관관계 (COR) | 50×50 corr | SVG 히트맵 |
| | 이상징후 (ALR) | 4 룰 × N 종목 | 4-column 카드 |
| **`/stock/[code]`** | 가격 차트 | OHLCV + 보조지표 | 캔들 + 멀티 라인 |
| | 채팅 패널 | 텍스트 + 액션 | HTML SSE |
| **`/strategies`** | 백테스트 결과 표 | 50×10 metrics | 표 + 정렬 |
| | 종목별 차트 | 가격 + B/S + 자본 | lwc v5 2-pane |
| | 메트릭 grid | 16 메트릭 | 4×4 카드 |
| | 거래 표 | trade 로그 | HTML grid |
| **`/backtesting`** | 입력 form | 6 필드 | HTML form |
| | KPI 비교 (CMP) | baseline vs 전략 | 3-column 박스 + α |
| | 차트 (CHT) | 가격 + B/S + 자본 + 기준선 | lwc v5 2-pane |
| | 거래 표 | trade 로그 + 손익% | HTML grid |
| **`/my`** | 자연어 → 위젯 그리드 | 동적 | 다양 |
| **`/explore`** | 종목 탐색 | 검색 + 결과 | 표 |
| **`/watchlist`** | 관심 종목 표 | 카테고리 | 표 + sparkline |

---

## C. 색상·라벨·단위 정책

### 색상 (Tailwind v4 + custom)

| 의미 | 색상 코드 | 사용 |
|---|---|---|
| 양 (수익, 매수) | `#1E9E5E` (POSITIVE) | 가격 상승, 매수 마커 |
| 음 (손실, 매도) | `#D33A3A` (NEGATIVE) | 가격 하락, 매도 마커 |
| 중립 | `#94a3b8` (NEUTRAL) | 기준선, 비활성 |
| 브랜드 (전략) | `#4F58B8` (STRATEGY) | 전략 자본 곡선 |
| 가격 라인 | `#1a1d24` (PRICE) | 메인 가격 |

### 상관관계 히트맵 색상 (3구간 분리)

- `corr < 0`: **회색→빨강** (음의 상관 강도)
- `0 ≤ corr < median`: 회색 (시장 평균 미만 약한 양의 상관)
- `corr ≥ median`: **회색→녹색** (시장 평균 이상 강한 양의 상관)

→ 한국 주식 50종목은 대부분 양의 상관 분포 (median 약 0.27)라 전통적 −1/+1 스케일은 대비 약함.

### 단위 / 통화 layer (자산군별 자동)

| 자산군 | 통화 | 심볼 | 메트릭 표기 |
|---|---|---|---|
| `korea-equity` | KRW | ₩ | "₩100,000,000" / "샤프 1.42" / "MDD −15%" |
| `us-equity` | USD | $ | "$100,000" / "샤프 1.42" / "MDD −15%" |

→ web `BacktestResponse.currency` + `currencySymbol` 응답 필드 기반 자동.

### 마커

- 매수: 가격 아래(`belowBar`) ▲ 녹색 + "매수" 텍스트 + size=2
- 매도: 가격 위(`aboveBar`) ▼ 손익색 (수익=녹/손실=빨) + "매도" 텍스트 + size=2
- hover tooltip: 일자 / 수량 / 체결가 / 손익% / 수수료·세금

---

## D. 결정 가이드 (새 위젯 추가 시)

```
1. 데이터 형태 식별 (시계열? 분포? 카테고리? 매트릭스?)
2. 본 문서 A 결정 트리에서 차트 종류 매핑
3. 색상·단위는 본 문서 C 정책 그대로
4. 자산군별 분기 필요 시 어댑터의 currency / benchmark 사용 (Skills 어댑터 부록 참조)
5. 라이브러리 선택:
   - 인터랙티브 시계열 → lightweight-charts v5
   - 매트릭스/커스텀 → SVG 직접
   - 단순 표/카드 → HTML + Tailwind
```

---

## E. 시연 임팩트가 큰 예시

- **/strategies**: 가격(pane 0, 검정) + 매수/매도 마커 + 자본 곡선(pane 1, 파란색)
- **/backtesting**: pane 1에 **전략 자본(실선) + 기준선(점선)** 두 라인 동시 비교
- **/market COR**: 50×50 SVG 히트맵 + 섹터 그룹 구분선 + 가로 스크롤 + hover tooltip
- **/market ALR**: 4 룰 색상 분리 박스 (RSI 빨강, 거래량 노랑, 신저점 빨강, 시장 괴리 파랑)
