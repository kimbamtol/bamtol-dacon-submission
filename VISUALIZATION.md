# VISUALIZATION.md — 차트·축·색·주석 규칙

> 작성일: 2026-04-26
> 본 문서는 위젯별 차트 종류·축 스케일·색상·라벨·주석을 확정한다. 디자인 토큰(폰트·간격·라운드 등)은 `DESIGN.md` (Koyfin 방식)가 별도 담당. 본 문서는 **차트 의미·시맨틱**에 집중.
> 단위·표시 형식은 `ANALYSIS.md §12`를 인용. 색상은 `INSIGHT.md §12.2`의 위임을 받아 본 문서가 확정.

---

## 0. 작성 원칙

1. **시맨틱 우선** — 색은 의미를 갖는다. 단순 장식 X. 상승=초록, 하락=빨강, 면책=회색, 인용=파랑, 강조=오렌지 (`§2`).
2. **단위 일관** — 모든 수치 표시는 `ANALYSIS.md §12` 형식 따름. 서식 자유 X.
3. **라이브러리 단일** — `lightweight-charts`(시계열) + `recharts`(레이더·산포도·바). 트리맵·상관 히트맵은 React + SVG 자체 구현 (외부 라이브러리 추가 도입 금지).
4. **한국어·영문 ID 병기** — 축 라벨은 한국어, 코드 식별자는 영문. 차트 내 위젯 ID는 항상 영문.
5. **접근성 — 색맹·다크 모드 대응** — 색만으로 정보 구분 X. 항상 패턴·라벨·아이콘 동반.

---

## 1. 위젯별 차트 종류

| ID | 차트 종류 | 라이브러리 | 핵심 인풋 |
|---|---|---|---|
| **W0** | 카드 3개 (텍스트 + 근거 위젯 ID 링크) | 자체 컴포넌트 | LLM 합성 결과 (`INSIGHT §5`) |
| **W1** | 라인 차트 (KOSPI / KOSDAQ 듀얼) | lightweight-charts | `getMarketIndex` |
| **W2** | 트리맵 그리드 (섹터별 셀, 등락률 색상). 기본 `RETURN 1W`, 토글 `1M`·`3M` (`WIDGETS §1` + `INSIGHT §5.3`) | React + SVG 자체 구현 | `getSectorHeatmap` (period 토글 시 재호출) |
| **W3** | 리스트 카드 (사용자 즐겨찾기) | 자체 | localStorage |
| **W4** | 산포도 (X축 변동성, Y축 모멘텀, 버블=시총) | recharts | `calcIndicator(VOL, MOMENTUM_60D)` × universe |
| **W5** | 레이더 5축 (톱3 전략 동시) | recharts | `runBacktest` 톱3 (`ANALYSIS §9`) |
| **W6** | 리스트 (MDD 임계 초과 종목) | 자체 | `calcIndicator(MDD)` |
| **A1** | 라인 / 캔들 (단일 또는 다중 종목) | lightweight-charts | OHLCV |
| **A2** | 카드 (RSI·MACD·STOCH 단일 수치 + 짧은 코멘트) | 자체 | `calcIndicator` |
| **A3** | 카드 (SHARPE·MDD·VOL 단일 수치 + sparkline) | 자체 + sparkline | `calcIndicator` |
| **A4** | 비교표 (다중 컬럼 / 섹터 그리드 변형) | 자체 테이블 | `calcIndicator` 또는 `getSectorAggregate`+`getSectorHeatmap` |
| **A5** | 순위표 (정렬 리스트) | 자체 | `calcIndicator` 정렬 / `findOutliers` / `getSectorAggregate` |
| **A6** | 히트맵 (50×50 상관계수) | React + SVG 자체 구현 | `getCorrelation` |
| **A7** | 산포도 (단·이중 변수) | recharts | OHLCV 또는 `calcIndicator` |
| **A8** | 백테스트 패널 (수익곡선 + 월별 히트맵 + 드로우다운) | lightweight-charts + 자체 | `runBacktest` |
| **A9** | 마크다운 텍스트 + 면책 블록 | 자체 | LLM 합성 |

---

## 2. 색상 시맨틱

### 2.1 핵심 팔레트 (Light / Dark 공통 시맨틱)

| 의미 | 라이트 | 다크 | 사용처 |
|---|---|---|---|
| **상승 (positive)** | `#16A34A` (green-600) | `#22C55E` (green-500) | 수익률 +, 캔들 양봉, 모멘텀 ≥0 |
| **하락 (negative)** | `#DC2626` (red-600) | `#EF4444` (red-500) | 수익률 −, 캔들 음봉, MDD |
| **중립 (neutral)** | `#6B7280` (gray-500) | `#9CA3AF` (gray-400) | 0 근사, 비교 기준선 |
| **인용 / 링크 (citation)** | `#2563EB` (blue-600) | `#3B82F6` (blue-500) | A9 위젯 ID 링크, 클릭 가능 영역 |
| **강조 (selected/outlier)** | `#EA580C` (orange-600) | `#F97316` (orange-500) | 사용자 선택 종목, 이상치, threshold 돌파 |
| **면책 (disclaimer)** | `#6B7280` (gray-500) 텍스트 / `#F3F4F6` (gray-100) 배경 | `#9CA3AF` (gray-400) 텍스트 / `#1F2937` (gray-800) 배경 | A9 면책 인용블록 — 회색 고정 (`INSIGHT §1.3·§12.2`) |
| **주의 / 경고 (warning, 면책과 별개)** | `#F59E0B` (amber-500) | `#FBBF24` (amber-400) | 임계 돌파·운영 경고 표시 (면책 X) |

### 2.2 음·양 강조 규칙

- **숫자 표시**: 양수는 `+` 접두 + 상승색, 음수는 `−` (마이너스 부호 명시) + 하락색
- **0 근사** (|x| < 0.0005): "≈0%" 회색 (`ANALYSIS §12`)
- **차트 영역 채움**: 양 영역은 상승색 alpha 0.1, 음 영역은 하락색 alpha 0.1

### 2.3 색맹 보정

- **상승/하락**: 색 + 화살표 아이콘 (▲/▼) 동반 — 색 단독 식별 금지
- **히트맵 (W2·A6)**: viridis 또는 RdYlGn-with-pattern (음영 패턴 추가)
- **산포도 (W4·A7)**: 마커 모양도 카테고리별 변경 (●·■·▲)

---

## 3. 축·스케일 규칙

### 3.1 시간축 (X)

- 단위: **거래일**. 캘린더 일수 X (`ANALYSIS §0`)
- period별 기본 tick: `1W`=일별, `1M`=주별, `3M`=주별, `1Y`=월별, `ALL`=월별
- 주말·공휴일 갭 자동 squeeze (lightweight-charts 기본)
- KST 표기, 형식 `YYYY-MM-DD`

### 3.2 가격축 (Y, KRW)

- 천 단위 콤마 (`ANALYSIS §12`): `78,500`
- 단위 표기: 우측 상단 `(KRW)`
- 자동 스케일 — 종목별 가격 차이 큰 비교 시 **로그 스케일** 옵션 (A1 다중 종목)

### 3.3 % 축

- 형식: `+8.7%`, `−3.2%`, 소수점 1자리 (`ANALYSIS §12`)
- 0 라인은 항상 굵게 (`stroke-width: 1.5`, gray-500)
- MDD 차트는 0이 상단, 음수 아래로 (`drawdown` 시각 관행)

### 3.4 무차원 (RSI·STOCH·SHARPE 등)

- RSI·STOCH: [0, 100] 고정. 30·70 (RSI), 20·80 (STOCH) 임계 점선
- SHARPE: 자동 스케일. 0 라인 굵게
- 임계선 색: `gray-400` 점선, threshold 돌파 시 `orange` 점선

---

## 4. 라벨·주석 규칙

### 4.1 수치 표기 (`ANALYSIS §12` 통일)

| 종류 | 형식 |
|---|---|
| % | `+8.7%`, `−3.2%`, 소수점 1자리, 0 근사 `≈0%` |
| 가격 (KRW) | `78,500원` 천 단위 콤마 + `원` 접미 (`ANALYSIS §12`) |
| 무차원 | SHARPE `1.42` 소수점 2자리 고정. RSI·STOCH `67.4` 소수점 1자리 |
| 비율 [0,1] | `0.55` 또는 `55%` (WIN_RATE는 `INSIGHT §3.1` 표시 따름) |

### 4.2 차트 주석 (annotation)

- **threshold 돌파**: 점선 + 라벨 (`RSI 70 과매수`)
- **이벤트 마커**: 백테스트 진입/이탈 시점 ▲/▼
- **outlier 강조**: 마커 색 변경 + 라벨 (`X종목 -2.4σ`)
- **데이터 시작일**: 신규 상장 종목은 차트 좌측에 시작일 텍스트 (`INSIGHT §7 D 케이스`)

### 4.3 위젯 헤더 라벨

- 형식: `{위젯명} · {핵심 슬롯}` (예: `시계열 · 삼성전자 · 3M`)
- 우측 상단: 데이터 기준일 `2026-04-26` 회색 작은 텍스트

### 4.4 위젯 ID 인라인 표기 (A9 인용)

- A9 본문 내 `[A1]`·`[A2]` 표기는 인용색 (blue-600). hover 시 해당 위젯 강조 (orange-600 outline).
- 형식 표준은 `INSIGHT.md §4.1`.

---

## 5. 강조·인터랙션

### 5.1 Selected ticker

- W4·A7 산포도에서 사용자 선택 종목은 마커 크기 1.5×, 색 `orange-600`, 외곽선 추가.
- W2 히트맵에서 호버 종목은 셀 외곽선 + 정보 카드.

### 5.2 Outlier 강조

- W6·A5 outlier 모드 리스트에서 z-score |z| ≥ 2.0 행은 좌측에 `orange-600` 인디케이터 막대.
- 차트 (W4)에서 outlier 점은 외곽선 + 작은 라벨 동반.

### 5.3 Threshold 돌파

- 차트 위 threshold 라인은 점선. 돌파 영역은 음영 (alpha 0.05).
- 카드 (A2)에서 임계 돌파 시 카드 좌측 strip 색 변경 (RSI ≥70 → 하락 예고색).

### 5.4 Hover·Click

- Hover: 데이터 포인트 강조 + 툴팁 (정확 수치 + 일자)
- Click: 해당 종목 즉시 답변 대시보드 생성 (W4·W2 등 기본 위젯에서 — `WIDGETS.md §1.0` 시연 흐름)
- A9 인용 ID Click → 해당 위젯 스크롤 + 강조 펄스 (1.5초)

---

## 6. 반응형·접근성

### 6.1 브레이크포인트

| 폭 | 레이아웃 |
|---|---|
| ≥1280px (desktop) | 기본 레이아웃 (`WIDGETS.md §1` 격자) |
| 768~1279px (tablet) | W1+W2 한 줄, W3·W4 한 줄, W5·W6 한 줄 |
| <768px (mobile) | 모든 위젯 한 컬럼 세로 적층. W2 단순화 (섹터 평균 등락 카드 5개) |

### 6.2 색맹 대응

§2.3과 동일 — §6에서 4축(반응형·다크·모션·키보드+색맹) 한곳에서 검증 가능하도록 재인용.
- 상승/하락 색 + 화살표 아이콘 (▲/▼) 동반
- 히트맵: viridis 또는 RdYlGn-with-pattern
- 산포도: 마커 모양 카테고리별 (●·■·▲)

### 6.3 다크 모드

- `prefers-color-scheme` 자동 감지 + 사용자 토글
- 색 팔레트 §2.1 라이트/다크 컬럼 사용
- 차트 배경 `#0F172A` (slate-900) / 그리드 `#1E293B` (slate-800)

### 6.4 Motion

- 차트 transition 300ms ease-out 기본
- `prefers-reduced-motion: reduce`면 모든 transition 0ms
- 답변 대시보드 재조립은 위젯 fade-in 200ms stagger 50ms

### 6.5 키보드·스크린리더

- 모든 차트 영역 `role="figure"` + `aria-label="{위젯명} {요약}"`
- 데이터 포인트는 키보드 탐색 가능 (Tab + 화살표)
- A9는 일반 마크다운 (스크린리더 친화)

---

## 7. 차트 라이브러리 매핑 (구현 가이드)

| 차트 | 라이브러리 | 옵션 핵심 |
|---|---|---|
| 시계열 (W1, A1, A8 수익곡선) | `lightweight-charts` | timeScale.tickMarkFormatter 한국어, priceScale autoScale |
| 레이더 (W5) | `recharts` `RadarChart` | min/max 0/1 (정규화 §9.2 ANALYSIS), tickCount 5 |
| 산포도 (W4, A7) | `recharts` `ScatterChart` | dot.shape 카테고리별, ZAxis로 시총 버블 |
| 트리맵 (W2) | React + SVG 자체 구현 (squarified treemap 알고리즘) | 셀 색은 등락률 (§2.1 상승/하락). period 토글 (1W/1M/3M) 시 데이터 재호출 |
| 히트맵 (A6) | React + SVG 자체 구현 (선형 색 scale) | 50×50, 색 RdYlGn-with-pattern (§2.3) |
| 패널 (A8) | lightweight-charts (수익곡선·드로우다운) + 자체(월별 히트맵) | 3-row 레이아웃 |

라이브러리 외 도입 금지 (`§0 원칙 3`).

---

## 8. 검증 (Sanity Checks)

| ID | 검증 | 실패 시 |
|---|---|---|
| **V-V1** | 모든 % 수치 형식이 `ANALYSIS §12` 따름 | 표시 변환 함수 통과 후 노출 |
| **V-V2** | 색상 사용이 §2.1 시맨틱 매트릭스 따름 (상승/하락/중립/인용/강조/면책/주의 7종 외 사용 금지) | 디자인 토큰 외 색 차단 |
| **V-V3** | 색맹 모드 토글 시 패턴·아이콘 동반 (§2.3) | 토글 회귀 테스트 |
| **V-V4** | 다크 모드에서 텍스트 대비 ≥ 4.5:1 (WCAG AA) | 색 페어 검증 |
| **V-V5** | reduced-motion 환경에서 transition 0ms | E2E 테스트 |
| **V-V6** | 차트 라이브러리가 §1 매핑 외 사용되지 않음 | import lint |
| **V-V7** | 모든 차트에 `aria-label` 존재 | 접근성 lint |
| **V-V8** | 헤더에 데이터 기준일 표시 (`2026-04-26`) | 누락 시 노출 차단 |

---

## 관련 문서

- `ANALYSIS.md §12` — 단위·정규화 규칙 (본 문서 §4 인용)
- `INSIGHT.md §12.2` — 색·강조 위임 (본 문서 §2 확정)
- `WIDGETS.md §1·§2` — 위젯 라인업 (본 문서 §1 매핑)
- `ROUTING.md §0 원칙 4` — 데이터 한계 정직 노출 (본 문서 §4.3 기준일 표기)
- `DESIGN.md` — Koyfin 방식 디자인 토큰 (폰트·간격·라운드·그림자)
- `glossary.md §5` — 시각화 용어
