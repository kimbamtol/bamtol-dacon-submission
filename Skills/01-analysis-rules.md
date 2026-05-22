# 01 — 분석 규칙 카탈로그

데이터 → 시그널 변환의 단일 진실원. Skills.md의 가장 두꺼운 챕터.

---

## A. 보조지표 (technical indicators)

`web/lib/indicators/series.ts` · 모든 자산군 공통.

| 지표 | 입력 | 핵심 파라미터 | 출력 | 사용 페이지 |
|---|---|---|---|---|
| **SMA(N)** | close[] | period | 이동평균 라인 | /stock 차트 토글 |
| **EMA(N)** | close[] | period (Wilder) | 지수이동평균 | /stock 차트 토글 |
| **RSI(N)** | close[] | period (Wilder) | 0~100 | /stock, /strategies, /backtesting, /market 알럿 |
| **MACD** | close[] | fast=12, slow=26, signal=9 | (macd, signal, hist) | /stock 차트 토글 |
| **Bollinger Band** | close[] | period=20, σ=2 | (upper, middle, lower) | /stock 차트 토글 |
| **Stochastic %K** | high/low/close[] | period=14, smooth=3 | 0~100 | /strategies, /backtesting |

---

## B. 백테스트 전략 preset 10종

`engine/app/strategies/presets/` (StockNote Python). `/strategies` 사전 계산 50×10×1Y.

| Preset | 진입 조건 | 청산 조건 | 분류 |
|---|---|---|---|
| **rsi_reversal** | RSI(14) < oversold (=30) | RSI > overbought (=70) | 역추세 |
| **stochastic** | %K(14, smooth=3) < oversold (=20) | %K > overbought (=80) | 역추세 |
| **golden_cross** | SMA(50) crosses_above SMA(200) | crosses_below | 추세 추종 |
| **sma_crossover** | SMA(short) crosses_above SMA(long) | crosses_below | 추세 추종 |
| **bollinger_band** | close ≤ BB lower | close ≥ BB upper | 평균회귀 |
| **mean_reversion** | close < SMA(N) − k·σ | close > SMA(N) + k·σ | 평균회귀 |
| **momentum** | N일 수익률 > threshold | 추세 약화 시 | 모멘텀 |
| **macd** | MACD crosses_above signal | crosses_below | 추세 |
| **volatility_breakout** | 전일 range × k 돌파 | 종가 정리 | 돌파 |
| **disparity** | 이격도 (close/MA × 100) 임계 진입 | 이격도 회복 시 | 평균회귀 |

---

## C. 사용자 정의 전략 빌더 (`/strategies` 우측 빌더)

`web/lib/strategy-tuning/spec.ts` · 정해진 후보값에만 스냅. 슬라이더 조절 → preset 매핑.

### 단일 base 3종

```
RSI 과매도 반전:
  - rsi_period: [7, 14, 21], default 14
  - oversold:   [25, 30, 35], default 30
  - 진입: RSI < oversold / 청산: RSI > 70

스토캐스틱 과매도:
  - stoch_period: [9, 14, 19], default 14
  - oversold:     [15, 20, 25], default 20
  - 진입: %K < oversold / 청산: %K > 80

골든크로스:
  - fast_period: [20, 50],    default 50
  - slow_period: [100, 200],  default 200
  - 진입: SMA(fast) crosses_above SMA(slow) / 청산: crosses_below
```

### Combo (AND/OR) — 두 base 결합

`{kind: "combo", logic: "AND"|"OR", a: spec, b: spec}` → engine ConditionDef composite로 합성.
- AND: 두 base 진입 조건 모두 충족 시 매수.
- OR: 둘 중 하나라도 충족 시 매수.
- 슬롯 최대 3개 (시연 자원 제한).

---

## D. 자동 탐지 알럿 4 룰 (`/market` ALR 카드)

`web/lib/market/anomalies.ts` · 1시간 캐시.

| 룰 ID | 조건 | 임계값 | 강도 정렬 |
|---|---|---|---|
| **rsi_oversold** | RSI(14) < 30 | 정확히 30 | RSI 낮을수록 강함 |
| **volume_spike** | 오늘 거래량 ≥ 직전 20일 평균 × 2 + 평균 ≥ 10000주 | 2배 + 저거래량 방어 | 비율 클수록 강함 |
| **drawdown_low** | 최근 30일 신저점 + 당일 음수 변동 | 신저점 + 하락 | 낙폭 클수록 강함 |
| **market_alpha** | 1Y 누적 \|Jensen α (자기 시장 벤치마크)\| ≥ 30%p | 30%p, 상위 10건만 | \|α\| 클수록 강함 |

알럿 카드 클릭 → `/stock/[code]?alert=<rule_id>` → ChatPanel이 prompt draft 자동 채움 (04 참조).

---

## E. 자산군 무관성 검증 (예시)

| 분석 규칙 | 005930 (한국) | AAPL (미국) | 차이 |
|---|---|---|---|
| RSI(14) < 30 | RSI 낮을 때 매수 | RSI 낮을 때 매수 | 없음 — 동일 룰 |
| 골든크로스 50/200 | SMA cross | SMA cross | 없음 |
| 30일 신저점 | 적용 | 적용 | 없음 |
| 자동 탐지 | KRW DB 50종목 | USD CSV 5종목 | 데이터 출처만 |

→ Skills.md 분석 규칙은 자산군과 독립.

---

## 입력 → 판정 → 시각화 → 인사이트 흐름 예시

**입력**: 종목 005930 (삼성전자), 2026-04-25 종가 271,000원, 직전 봉 285,000원, RSI(14) = 22.4

```
판정:
  - rsi_oversold 룰: RSI 22.4 < 30 → MATCH (강도 7.6)
  - drawdown_low 룰: 30일 신저점 + 당일 -4.9% → MATCH (강도 0.049)

시각화 (03 참조):
  - /market ALR 카드: "RSI 과매도" 그룹 1행 + "30일 신저점" 그룹 1행
  - 차트: pane 0 가격 + 마커, pane 1 RSI 지표

인사이트 (04 참조):
  - 클릭 → /stock/005930?alert=rsi_oversold
  - ChatPanel 자동 draft: "이 종목 RSI가 과매도 구간인데, 작동 원리와 진입 시 주의점 설명해줘."
  - 면책 트리거: 단기 매매 권유 패턴 → 면책 17종 중 #3 자동 첨부
```
