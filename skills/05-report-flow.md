# 05 — 리포트 구성 흐름

페이지별 진입 → 결과 흐름. 사용자 동선 + 자산군별 분기.

---

## A. 페이지 인벤토리 (7 페이지)

| URL | 역할 | 데이터 출처 | 카드 (위젯) |
|---|---|---|---|
| `/market` | 시장 개요 (기본 진입) | KIS DB + snapshot + correlation + anomalies | 핫 종목 / W0 / W1 / W2 / **ALR** / **COR** |
| `/stock/[code]` | 종목 상세 | KIS DB + LLM | 가격 차트 + 보조지표 토글 + AI 채팅 (?alert=*) |
| `/strategies` | 사전 계산 백테스트 비교 | results.json (50×10×1Y) | 표 + 종목별 차트 + 16 메트릭 + 거래표 + 빌더 |
| `/backtesting` | 라이브 백테스트 (어댑터) | engine 라이브 호출 + 어댑터 | 입력 form + KPI 비교(CMP) + 차트(CHT) + 거래표 |
| `/my` | 자연어 → 위젯 그리드 (구 컨셉) | LLM action_widget_append | 동적 |
| `/explore` | 종목 탐색 | universe + 검색 | 종목 카드 |
| `/watchlist` | 관심 종목 | localStorage seed 5 | 표 + sparkline |

---

## B. 페이지별 흐름

### `/market` — 시장 개요 진입

```
1. SSR Promise.all 병렬:
   - loadHotStock (오늘의 핫 종목 1건)
   - getCorrelationMatrix (50×50, 1일 캐시)
   - getAnomalies (4 룰 탐지, 1시간 캐시)
2. 카드 렌더 순서:
   ┌─────────────────────────┐
   │ 오늘의 핫 종목 (hero)   │
   ├─────────────────────────┤
   │ W0 / W1·W2 그리드      │
   ├─────────────────────────┤
   │ ALR — 이상징후 (4 그룹)│  ← 클릭 → /stock?alert=*
   ├─────────────────────────┤
   │ COR — 상관관계 히트맵  │  ← hover, 클릭 → /stock
   └─────────────────────────┘
```

### `/stock/[code]` — 종목 상세

```
1. SSR: 종목 메타 + LLM 컨텍스트 prefetch
2. ?alert=<rule_id>가 있으면 ChatPanel useEffect로 prompt draft 자동 입력
3. 화면 분할: 차트 65 / 채팅 35 (resize bar)
4. 차트: 가격 캔들 + 보조지표 토글 (RSI/MACD/BB/MA/Stoch)
5. 채팅 send:
   - SSE → server LLM
   - chart_action 응답이면 confirmation 카드 → [실행] 시 차트 변경
   - 면책 자동 첨부
```

### `/backtesting` — 라이브 백테스트

```
1. SSR: 모든 어댑터 universe + availableRange + disclaimer prefetch
2. 첫 진입 자동 실행 (default 값으로 1회):
   - 자산군 기본 = korea-equity, 종목 = 첫 시드 전략
3. form 변경 → [백테스트 실행] 버튼:
   - POST /api/backtest/run
   - 어댑터로 OHLCV / fee / benchmark 가져옴
   - engine 호출 (commission/tax/slippage 어댑터 값 전달)
   - web 후처리: trades cutoff + 강제 청산 + risk metrics + baseline
4. 결과 카드 3개:
   ┌─────────────────────────┐
   │ CMP — KPI 비교 3-col    │  ← baseline / strategy / α
   ├─────────────────────────┤
   │ CHT — 가격+마커+자본곡선│  ← lwc v5 2-pane
   ├─────────────────────────┤
   │ TRD — 거래 기록 표      │  ← 손익% 컬럼
   └─────────────────────────┘
5. 자산군 변경 → 종목/날짜/통화 자동 갱신 + auto-run
```

### `/strategies` — 사전 계산 비교

```
1. SSR: results.json (19.4MB) 모듈 캐시 read
2. URL ?preset=&code= 또는 default
3. 좌측: 빌더(슬라이더 + 내 전략 리스트) + cached 표
4. 우측: 종목 차트 + 메트릭 + 거래표 + AI 채팅
5. 빌더 추가된 전략 → /backtesting 메뉴 안내 한 줄
```

---

## C. 시연 동선 시나리오 3건 (해커톤 1분 시연용)

### 시나리오 ① — "AI 코파일럿이 차트를 직접 조작"

| 단계 | 동작 | 예상 화면 |
|---|---|---|
| 1 | `/stock/005930` 진입 | 가격 캔들 차트 + 우측 AI 채팅 (인삿말) |
| 2 | 채팅에 "RSI 추가해줘" 입력 → 전송 | 채팅에 사용자 말풍선 + assistant pending |
| 3 | server LLM → `chart_action` 분류 | confirmation 카드 노출 ("차트에 RSI(14) 추가하시겠습니까?") |
| 4 | [실행] 클릭 | 차트 하단 pane에 RSI(14) 라인 등장 |

- **성공 기준**: 4단계에서 RSI 라인 등장 + confirmation 카드 사라짐.
- **Fallback**: LLM이 chart_action 분류 실패 시 → 텍스트 안내로만 응답 ("RSI 14 토글은 차트 위 보조지표 메뉴에서 활성화하세요"). 시연 시 우측 보조지표 토글 직접 클릭으로 수동 시연 가능.

---

### 시나리오 ② — "이상징후 → 진단 → AI 분석" 풀 흐름

| 단계 | 동작 | 예상 화면 |
|---|---|---|
| 1 | `/market` 진입 | ALR 카드 4 그룹 (RSI 과매도 / 거래량 폭증 / 신저점 / 시장 괴리) |
| 2 | "거래량 폭증" 그룹의 한미반도체 (예시) 클릭 | `/stock/042700?alert=volume_spike` 이동 |
| 3 | 종목 페이지 진입 | ChatPanel input에 prompt draft 자동 채움 ("오늘 거래량이 ...") |
| 4 | 사용자 [전송] | AI 분석 텍스트 + 면책 자동 첨부 (T-Snapshot 등) |

- **성공 기준**: 3단계에서 input에 한국어 prompt가 자동 입력되어 있어야 함.
- **Fallback**:
  - 시연 당일 알럿 룰별 0건이면 ALR 카드에 "주요 이상징후 없음" 표시 → 시나리오 ②는 "RSI 과매도" 그룹만 살아있는 형태로 시연. 또는 임계값 demo 모드 (TODO).
  - LLM 응답 지연 시 pending 마커가 표시되므로 "AI 처리 중" 인지 가능.

---

### 시나리오 ③ — "범용성 — 같은 룰을 미국 주식에 적용"

| 단계 | 동작 | 예상 화면 |
|---|---|---|
| 1 | `/backtesting` 진입 | 한국주식·삼성전자·시드 첫 전략 default로 자동 실행 → 결과 카드 3개 (CMP / CHT / TRD) |
| 2 | 자산군 select → "미국 주식 (NASDAQ 5종목 PoC)" | 종목 자동 AAPL, 통화 자동 $, 날짜 자동 가용 윈도우로 clamp |
| 3 | (자동 실행) [백테스트 실행] | 동일 전략, 동일 룰, S&P 500 벤치 + USD 표기로 결과 갱신 |
| 4 | KPI 비교 박스 확인 | baseline / strategy / α 모두 USD 단위, **벤치 라벨 = "S&P 500 지수"**, 수수료 = "SEC fee 0.00229%" |

- **성공 기준**: 2~3단계 후 차트의 가격 라인이 AAPL 가격(~$200~$270 범위)으로 갱신 + α 박스의 통화 단위가 $로 변경.
- **Fallback**:
  - 정적 CSV이라 데이터 가용 윈도우 (시작/종료 날짜)가 한국과 다름 — 자동 clamp로 처리. 사용자가 윈도우 밖 날짜 입력 시 datepicker `min/max`로 차단.
  - engine 미가동 시 친절 에러 카드 ("백테스팅 엔진 일시 점검 중. [전략 비교]에서 캐시 결과 확인 가능") 노출.

---

## D. 자산군별 분기 처리

| 분기점 | korea-equity | us-equity |
|---|---|---|
| 통화 표기 | ₩ + 한국 숫자 포맷 | $ + 미국 숫자 포맷 |
| 벤치마크 | KOSPI / KOSDAQ (종목별 자동) | S&P 500 |
| 수수료/세금 | KIS 0.015% / 0.18% | retail 0% / SEC 0.00229% |
| 데이터 source | TimescaleDB (KIS ETL) | 정적 CSV (yfinance 1.3.0) |
| 가용 기간 | KIS ETL 적재 범위 | CSV 1Y 윈도우 |
| 면책 (T9 universe) | 50종목 한정 | 5종목 PoC 한정 |

→ 분기 전부 어댑터 메타 (`displayName / currency / feeProfile / disclaimer / availableRange`) 자동 사용. 코어 코드는 자산군 무관.

---

## E. 인사이트 결합 패턴

**페이지별로 "데이터 → 분석 룰 → 시각화 → AI 인사이트" 흐름이 일관**.

```
[모든 페이지 공통]
SSR fetch (어댑터)
  → 데이터 정규화
    → 분석 룰 적용 (01)
      → 메트릭 계산 (02)
        → 시각화 결정 (03)
          → AI 컨텍스트 + 면책 (04)
            → 사용자 화면
```

→ 본 흐름이 Skills.md 패키지 5 카테고리(01~05)의 실제 적용 사례.
