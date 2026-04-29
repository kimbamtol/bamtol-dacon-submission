# 구현 TODO — bamtol-dacon

대회 일정: **기획서 D+2 (~2026-04-30), 구현 D+14**.
Codex 토의 결론(Round 1) 기반 풀 패키지 5건. 각 작업 단위마다 Codex Round 1 리뷰 → 패치 → commit/push.

---

## 작업 진행 (구현 → 정리)

### ① D. VaR / Beta 메트릭 추가 — `completed` (commit `f6ccf48`)

- `lib/backtest/risk-metrics.ts` (VaR 95/99 / Beta / Jensen α, 5 unit tests)
- `/api/backtest/run` 응답에 risk 추가
- `/backtesting` + `/strategies` 메트릭 카드 노출
- `/strategies` 모듈 캐시 (key=generated_at|preset|code)
- **KOSDAQ 종목 자동 벤치 매핑** (`universe.market` 활용)
- Codex Round 1: 3 MAJOR patched (cache key, α 라벨 분리, KOSDAQ 매핑) — GO

### ② B. 상관관계 히트맵 `/market` — `completed` (commit `601121d`)

- `lib/market/correlation.ts` (DB 50종목 1Y, intersection only, MIN_PAIR_BARS=120)
- 모듈 캐시 1일 + in-flight stampede 가드
- `/api/market/correlation` async + max-age=300
- `/market` COR 카드 — SVG 50×50 셀 + hover tooltip + 섹터 구분선 + 가로 스크롤
- **3구간 색상 분리** (Codex Round 1 MAJOR fix): 음=빨강 / 약양=회색 / 강양=녹색
- 실제 DB: median 0.276, min -0.086, max 0.854

### ③ C. 이벤트 드리븐 알럿 카드 `/market` — `completed` (commit `33cd58b`)

- `lib/market/universe-ohlcv.ts` (공통 데이터 레이어, correlation도 refactor)
- `lib/market/anomalies-types.ts` (client 안전 type)
- `lib/market/anomalies.ts` — 4 룰 평가 (RSI<30 / 거래량×2 / 30일 신저점 / Jensen α≥30%p, MAX 10건)
- `/api/market/anomalies` 1시간 TTL
- `/market` ALR 카드 (W1/W2 아래·히트맵 위, 4 그룹)
- **종목 클릭 → /stock/[code]?alert=<type>** + ChatPanel **prompt draft 자동 채움** (Codex MAJOR fix)
- 결과: 15건 / 13종목

### ④ E. Skills.md 자산군 어댑터 PoC — `completed` (commit `7773fd0`)

- `lib/data/adapters/types.ts` — DataAdapter 인터페이스 (Codex 메타 5건 + getAvailableRange)
- `lib/data/adapters/{korea-equity,us-equity,fx,registry}.ts`
- `web/data/samples/us/*.csv` 6건 (yfinance 1.3.0 1Y, 275 bars × 6) + fetch.py
- `engine/app/strategies/router.py` — `commission_rate / tax_rate / slippage_ticks` optional 추가 (backward-compat)
- `/api/backtest/run` — assetClass 받아 어댑터 사용
- `/backtesting` — 자산군 select + 통화 동적 + 가용 윈도우 datepicker + **disclaimer UI 노출** + 자산군 변경 시 날짜 자동 clamp
- `decisions/ADR-008-자산군-어댑터-PoC.md`
- E2E: US AAPL 268 bars / baseline +21.97% / strategy -18.05% / vs S&P 500 β=0.25
- E2E 한국 회귀: 결과 정확히 일치
- Codex Round 1: 3 MAJOR (Q3 disclaimer / Q4 가용 기간 / Q5 ADR 문서) 모두 patched

### ⑤ A. Skills.md 단일 산출물 + zip 패키징 — `in_progress`

- `skills/Skills.md` — 인덱스 + 평가 sub-기준 1:1 매핑표 + ADR-008 별도 부록 A
- `skills/01-analysis-rules.md` — 보조지표 6 + preset 10 + 빌더 + 알럿 4룰 + 자산군 무관성 검증
- `skills/02-metric-definitions.md` — 성과 13 + 리스크 4 + baseline + 출처
- `skills/03-viz-selection.md` — 데이터→차트 결정 트리 + 페이지별 매핑 + 색상/통화 layer
- `skills/04-insight-triggers.md` — 면책 16 + forbidden 8 + 액션 4 + 알럿 prompt 4 + 흐름 예시
- `skills/05-report-flow.md` — 페이지 7 + 시연 시나리오 3 + 자산군 분기
- `skills/build-zip.sh` + `skills/skills.zip` (16.7KB / 6 파일 32KB)
- 한국어 중심, 코드 최소화, "입력→판정→시각화→인사이트" 흐름 예시 위주 (Codex 권고)
- 각 파일 4~6KB 균등
- ⏳ Codex Round 1 검토 대기 → MAJOR fix → 최종 commit

---

## 진행 룰 (회고)

- 각 작업: Codex Round 1 토의 (시작 전) → 구현 → Codex Round 1 리뷰 → 패치 → commit/push
- 5건 모두 fresh Codex 1라운드 (22분 가드, MAJOR 1~5 patched)
- 매 commit 메시지에 작업 ID(`①`~`⑤`) 명시
- 진행 상태: 본 파일 + Claude TaskList 양쪽 동기화
