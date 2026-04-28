# 구현 TODO — bamtol-dacon

대회 일정: **기획서 D+2, 구현 D+14**.
Codex 토의 결론(Round 1) 기반 풀 패키지 5건. 각 작업 단위마다 Codex Round 1 리뷰 → 패치 → commit/push.

---

## 작업 순서 (구현 → 정리)

### ① D. VaR / Beta 메트릭 추가 — `pending`

**목표**: `/backtesting` + `/strategies` 결과에 정량 리스크 지표(VaR, Beta, Beta-α) 추가.

**위치**:
- `web/lib/backtest/risk-metrics.ts` 신규 (engine 결과 + KOSPI 인덱스 series 후처리)
- `web/app/api/backtest/run/route.ts` (응답에 risk 필드 추가)
- `web/app/backtesting/client.tsx` 메트릭 카드 확장
- `web/app/strategies/page.tsx` 메트릭 그리드 확장

**구현**:
- VaR 95% / 99% (히스토리컬 시뮬레이션, equity 일별 returns 분포의 percentile)
- Beta = cov(strategy_returns, kospi_returns) / var(kospi_returns) — 인덱스: KOSPI 일봉 (이미 보유)
- Beta-α = strategy_return - beta × kospi_return
- engine 변경 X (cached results.json 영향 차단)

**완료 기준**:
- typecheck + test 통과
- 결과 카드에 "VaR 95% / Beta / Beta-α" 노출
- E2E smoke (스토캐스틱 14/20, 005930, 1Y, 1억)
- Codex Round 1 GO

---

### ② B. 상관관계 히트맵 `/market` — `pending`

**목표**: 50종목 1Y 종가 상관관계 매트릭스 시각화.

**위치**:
- `web/app/api/market/correlation/route.ts` 신규 (50×50 corr 계산)
- `web/app/market/correlation-heatmap.tsx` 신규 (SVG 또는 lwc 셀)
- `web/app/market/page.tsx`에 위젯 카드 추가 (W3?)

**구현**:
- 50종목 × 1Y daily close → returns → Pearson 상관계수 매트릭스
- SVG 셀 + diverging 색상 (-1=빨강 / 0=흰색 / 1=녹색)
- hover tooltip (두 종목명 + 상관계수)
- 섹터 그룹핑 (옵션) / 상위 N 필터 / 검색

**Codex 함정**: 50×50 과밀 — 셀 크기 / hover / 섹터 정렬 필수.

**완료 기준**:
- /market에 위젯 추가, 클릭 → 두 종목 비교 유도
- typecheck + test 통과
- Codex Round 1 GO

---

### ③ C. 이벤트 드리븐 알럿 카드 `/market` — `pending`

**목표**: "오늘의 시장 이상징후" 카드 — 4 룰 자동 탐지.

**위치**:
- `web/lib/market/anomaly-detect.ts` 신규
- `web/app/api/market/anomalies/route.ts` 신규
- `web/app/market/anomaly-card.tsx` 신규 + page.tsx에 추가

**룰**:
1. RSI(14) < 30 (과매도)
2. 거래량 spike (직전 20일 평균 × 2 이상)
3. MDD 급확대 (최근 30일 신저점 갱신)
4. KOSPI 대비 괴리 (β-α > 5%p)

**구현**:
- 50종목 daily 1봉 + 최근 60봉으로 룰 평가
- 카드 클릭 → `/stock/[code]` 이동 (해당 룰 query string)
- "실시간" 과장 X — "탐지 시점: <오늘>"

**완료 기준**:
- /market에 알럿 카드 노출 (룰별 그룹)
- 클릭 시 종목 페이지로 이동 + AI 채팅 prompt 자동 입력
- Codex Round 1 GO

---

### ④ E. Skills.md 자산군 어댑터 PoC — `pending`

**목표**: 범용성 25점 직타 — 한국주식 외 자산군 어댑터 인터페이스 + 샘플 1건.

**위치**:
- `web/lib/data/adapters/types.ts` 신규 (DataAdapter 인터페이스)
- `web/lib/data/adapters/korea-equity.ts` (기존 KIS 코드 wrapping)
- `web/lib/data/adapters/us-stock.ts` 신규 (Yahoo Finance 또는 정적 CSV)
- `web/lib/data/adapters/fx.ts` 신규 (인터페이스만, 미구현 stub)
- `web/data/samples/us-equity-sample.csv` (AAPL/MSFT/GOOGL/AMZN/META 1Y)
- `web/app/explore/page.tsx`에 "자산군" select 추가 (한국주식 / 미국주식)

**구현**:
- DataAdapter 인터페이스: `getOhlcv(code, interval, range) → Bar[]` / `listUniverse() → {code,name,sector}[]`
- US 어댑터: 정적 CSV 로드 (외부 API 의존 X — 안정성)
- 평가 시연: "동일 백테스트 엔진을 미국 주식에도 적용 가능"

**완료 기준**:
- /explore에서 자산군 선택 → 미국 5종목 표시
- /strategies 또는 /backtesting에서 미국 종목 1건 백테스트 가능 (또는 스크린샷)
- Codex Round 1 GO

---

### ⑤ A. Skills.md 단일 산출물 + zip 패키징 — `pending` (마지막)

**목표**: 평가 항목 2 (Skills.md 설계 25점) 직타 산출물.

**위치**:
- `skills/` 폴더 신규 (repo root)
- `skills/Skills.md` (인덱스)
- `skills/01-analysis-rules.md` (시그널 카탈로그 — 위 ①②③ 결과 + 기존 indicators/backtest preset 추출)
- `skills/02-metric-definitions.md` (13 메트릭 + ① 추가된 VaR/Beta 공식표)
- `skills/03-viz-selection.md` (데이터 → 차트 결정 트리, ② 히트맵 포함)
- `skills/04-insight-triggers.md` (면책 16종 + 4 액션 분류기 + ③ 알럿 룰)
- `skills/05-report-flow.md` (페이지별 흐름)
- `skills/skills.zip` (스크립트 또는 수동)

**완료 기준**:
- 5 파일 + 인덱스 + zip
- 기획서에서 직접 인용 가능
- 다른 자산군에 적용하는 예시(④와 연동)

---

## 진행 룰

- 각 작업: **Codex Round 1 토의 (시작 전) → 구현 → Codex Round 1 리뷰 → 패치 → commit/push**
- Codex 1라운드 22분 넘기지 않음 (cancel + fresh)
- 매 commit 메시지에 작업 ID(`①` ~ `⑤`) 명시
- 진행 상태는 본 파일 + Claude TaskList 양쪽 동기화
