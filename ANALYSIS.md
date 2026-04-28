# ANALYSIS.md — 지표 계산·집계·결측 처리 규칙

> 작성일: 2026-04-26
> 본 문서는 `ROUTING.md`의 도구 카탈로그(§6)와 의도별 기본값(§5.3)을 정량적으로 받쳐주는 계산 명세다.
> 모든 metric·집계·결측 처리는 본 문서의 정의를 따른다. 코드 구현·LLM 인용·심사 응답 모두 동일.

---

## 0. 작성 원칙

1. **공식은 가능한 한 닫힌 형태로** — 모호한 "유사한 방식" 표현 금지. 모두 수식으로.
2. **거래일 기준** — 모든 period는 거래일(business day) 기준. 캘린더 일수 X.
3. **단순 가정 명시** — 무위험수익률 0%, 거래비용 미반영 등. 가정은 면책 트리거.
4. **결측치 → 면책** — 데이터 부족·결측은 계산 거부 + INSIGHT.md 면책 트리거.
5. **단위·스케일 명시** — 모든 metric에 단위 표기. % vs 배수 vs 절대값 혼동 금지.

---

## 1. 데이터 기본 가정

| 항목 | 값 |
|---|---|
| Universe | 50종목 (StockNote `universe.py` 기준, `decisions/ADR-003`) |
| 데이터 범위 | 2026-04-26까지의 일봉 + 분봉 OHLCV |
| 기준 시점 | 2026-04-26 종가 |
| 데이터 단위 | 일봉이 기본. 분봉은 W4 산포도·일중 분석에서만 사용 |
| 가격 기준 | 수정주가(adjusted close) 사용 — 배당·주식분할 반영 |
| 통화 | KRW (단위 변환 없음) |
| 무위험수익률 r_f | **0% 가정** (단순화 — 면책 트리거) |
| 거래비용 | 0% 가정 (백테스트 결과의 단순 비교에 사용) |
| 시간대 | KST (UTC+9) |

---

## 2. period 정의 (거래일 기준)

| period 코드 | 거래일 수 | 설명 |
|---|---|---|
| `1W` | 5 | 1주일 |
| `1M` | 22 | 1개월 |
| `30D` | 30 | 30거래일 (VOL 일간 표시 전용) |
| `3M` | 66 | 3개월 |
| `1Y` | 252 | 1년 (연환산 기준) |
| `ALL` | 가용 전체 | 종목별 데이터 시작일~2026-04-26 |

period가 가용 데이터보다 길면 §10 결측 규칙 적용.

---

## 3. Metric 정의 (총 13종)

`ROUTING.md §6.1`에서 선언된 metric 13종의 정확한 계산 공식.

> **입력 시계열 — entity별 분리**
> - `stock`: 종목별 일봉 `close_t` 시퀀스 (수정주가)
> - `strategy`: 백테스트 산출 `equity_curve_t` 시퀀스 (시작 자본 1.0 정규화). SHARPE·MDD·VOL·RETURN·CAGR·MOMENTUM_60D는 이 곡선의 일별 수익률을 입력으로 사용. WIN_RATE는 거래 단위 집계.
> - `sector`: `getSectorAggregate(period, metric)`로 metric 단위로 직접 산출. 일별 종가 평균을 시계열로 만들지 않음 — 면책 노이즈 회피 (`§7`).
>
> **strategy SSoT 정책**
> - `runBacktest`(ROUTING §6)가 출력하는 `{sharpe, mdd, winRate, turnover, cagr}`가 **단일 진실 출처(SSoT)**. UI·A9 인용은 그 값을 사용.
> - 본 문서 §3·§9 공식은 ① 검증용 재계산(§13 V1~V8)과 ② 다른 period (예: 3M·1Y) 호출 시 사용.
> - runBacktest 출력과 ANALYSIS 재계산 값 차이가 metric별 허용오차 초과 시 → 데이터/구현 버그로 간주, 응답 차단(§13).
>
> | metric | abs_tol | rel_tol |
> |---|---|---|
> | SHARPE | 0.01 | 1% |
> | MDD | 0.005 (=0.5%p) | 1% |
> | WIN_RATE | 0.005 | — |
> | turnover | 0.02 | 2% |
> | CAGR | 0.002 (=0.2%p) | 1% |
>
> 판정: `abs(diff) ≤ abs_tol` 또는 `abs(diff) / abs(SSoT) ≤ rel_tol` 중 하나라도 만족하면 통과.

### 3.1 기술적 지표 (6종)

#### `RSI` (14일 고정)

```
gain_t = max(close_t - close_{t-1}, 0)
loss_t = max(close_{t-1} - close_t, 0)

avg_gain_14 = Wilder's smoothing of gain (period=14)
avg_loss_14 = Wilder's smoothing of loss (period=14)
  Wilder: x_t = (x_{t-1} × 13 + new_value) / 14
          x_14 = SMA_14 (초기값)

RS = avg_gain_14 / avg_loss_14   (avg_loss=0 이면 RSI=100)
RSI = 100 - 100/(1 + RS)
```

- **단위**: 무차원, 범위 [0, 100]
- **임계값**: ≥70 과매수, ≤30 과매도 (해설 인용 기준)
- **데이터 요구**: 최소 15거래일

#### `MACD` (12-26-9)

```
EMA_n(x_t) = α × x_t + (1-α) × EMA_n(x_{t-1}),  α = 2/(n+1)

MACD_line = EMA_12(close) - EMA_26(close)
Signal    = EMA_9(MACD_line)
Histogram = MACD_line - Signal
```

- **단위**: 가격 단위 (KRW). 비교 시 종목 가격 차이로 절대값 비교 무의미 → 부호·교차·다이버전스만 사용.
- **데이터 요구**: 최소 35거래일 (안정화 마진 포함)

#### `STOCH` (14-3-3)

```
high_14 = max(high_t, ..., high_{t-13})
low_14  = min(low_t, ..., low_{t-13})
%K_raw  = 100 × (close_t - low_14) / (high_14 - low_14)
%K      = SMA_3(%K_raw)
%D      = SMA_3(%K)
```

- **단위**: 무차원, [0, 100]
- **임계값**: ≥80 과매수, ≤20 과매도
- **데이터 요구**: 최소 18거래일 (14 + 3 − 1 + 3 − 1). 권장 안정화 마진 19거래일+

#### `MA20`, `MA60`

```
MA_n_t = (close_t + close_{t-1} + ... + close_{t-n+1}) / n
```

- **단위**: 가격 (KRW)
- **데이터 요구**: 각각 20·60거래일

#### `BBAND` (20-2)

```
middle_t  = MA20_t
std_20_t  = population_stdev(close_t..close_{t-19})   (n divisor — Bollinger 원전)
upper_t   = middle_t + 2 × std_20_t
lower_t   = middle_t - 2 × std_20_t
%B        = (close_t − lower_t) / (upper_t − lower_t)
bandwidth = (upper_t − lower_t) / middle_t
```

- **단위**: 가격(upper/middle/lower), 무차원(%B, bandwidth)
- **stdev 컨벤션**: BBAND은 population stdev (n divisor) — Bollinger 원전. 본 프로젝트의 `sampleStdev` (Bessel n−1)는 SHARPE/VOL용으로 별도. Codex 검토 2026-04-27에서 명시화.
- **range=0 (std=0) 컨벤션**: %B = 0.5, bandwidth = 0
- **데이터 요구**: 20거래일

### 3.2 리스크 지표 (3종 — period 파라미터)

#### `SHARPE(period)`

```
daily_return_t = (close_t - close_{t-1}) / close_{t-1}
mean_d = mean(daily_return over period)
std_d  = stdev(daily_return over period)

# r_f는 **연율(annual)** 무위험수익률. 본 프로젝트는 r_f = 0 가정 (§1, T2)

SHARPE = (mean_d - r_f / 252) × sqrt(252) / std_d
       = mean_d × sqrt(252) / std_d                 (r_f = 0)
```

- **단위**: 무차원 (annualized Sharpe ratio)
- **해석**: ≥1.0 양호, ≥2.0 우수, <0 손실
- **데이터 요구**: period 일수만큼 (`1Y` ≥ 252, `3M` ≥ 66, `ALL` ≥ 60)
- **r_f 차원**: 연율. 위 공식은 일별 수익률에서 일율(`r_f/252`)을 차감해 차원을 일치시킨 표준 표기.

#### `MDD(period)` (Maximum Drawdown)

```
rolling_max_t = max(close_0..close_t)  (period 윈도우 내)
drawdown_t    = (close_t - rolling_max_t) / rolling_max_t
MDD           = min(drawdown_t)  over period   (음수)
```

- **단위**: % (음수, 예: -0.15 = -15%)
- **해석**: -0.10 이상이면 양호, -0.30 이하면 위험
- **데이터 요구**: 최소 period 일수의 50%

#### `VOL(period)` (Volatility)

```
허용 period: 30D / 3M / 1Y / ALL  (ROUTING.md §6.1과 동일)

VOL_30D = stdev(daily_return over 30 trading days) × 100   (일간 %)
VOL_ANN = stdev(daily_return over period) × sqrt(252) × 100  (연환산 %)

period=30D → VOL_30D 반환 (일간 %)
period=3M / 1Y / ALL → VOL_ANN 반환 (해당 period로 stdev 계산 후 연환산)
```

- **단위**: %
- **해석**: VOL_ANN 20% 미만 안정적, 40% 초과 고변동
- **데이터 요구**: period에 해당하는 거래일 수의 50% 이상 (최소 30거래일). 미만이면 §10에 따라 거부.

### 3.3 성과 지표 (4종)

#### `RETURN(period)`

```
RETURN_period = close_t / close_{t-N} - 1

허용 period: 1W / 1M / 3M / 1Y
N: 1W=5, 1M=22, 3M=66, 1Y=252
```

- **단위**: % (예: 0.087 = +8.7%)
- **데이터 요구**: 해당 N 거래일
- **사용처**: ROUTING §5.3 I3·I6(sector) 기본 metric (`1W`), I6(stock) 기본 (`3M`) 등.

#### `CAGR` (period=ALL 고정)

```
N = prices.length                      (가격 관측 개수 — 간격 수 X)
N_years = N / 252
CAGR = (close_T / close_0)^(1/N_years) - 1
```

- **단위**: % 연환산
- **컨벤션**: 252개 close = 1년 (관측 개수 기준). Codex 검토 2026-04-27에서 확정.
- **데이터 요구**: 최소 60거래일 (3개월). 미만이면 계산 거부.

#### `MOMENTUM_60D` (60거래일 고정)

```
MOMENTUM_60D = close_t / close_{t-60} - 1
```

- **단위**: %
- **해석**: ≥0.10 강한 양의 모멘텀, ≤-0.10 약한 음의 모멘텀
- **데이터 요구**: 60거래일

#### `WIN_RATE` (백테스트 전용)

```
WIN_RATE = 수익 종결 거래 수 / 전체 종결 거래 수
```

- **단위**: 비율 [0, 1] (저장값). 표시 시 ×100 후 `%` 부착 (예: 0.58 → "58%")
- **적용**: strategy entity 전용. stock·sector에는 적용 X.
- **데이터 요구**: 최소 30회 거래 (미만 시 §11 T7)

---

## 4. Metric 단위·스케일 요약 (인용·표시 표준)

| metric | 단위 | 표시 형식 | 양·음 의미 |
|---|---|---|---|
| RSI, STOCH | 무차원 [0,100] | `72.3` | 절대값 |
| MACD, MA20, MA60, BBAND lines | KRW | `78,500` | 절대값 |
| BBAND %B | 무차원 [0,1+] | `0.83` | >1 상단 돌파 |
| SHARPE | 무차원 | `1.42` | + 양호 / − 손실 |
| MDD | % (음수) | `-15.3%` | 음수, 0에 가까울수록 좋음 |
| VOL_30D, VOL_ANN | % | `28.4%` | 낮을수록 안정 |
| RETURN_*, MOMENTUM_60D | % | `+8.7%`, `-3.2%` | + 상승 |
| CAGR | % 연환산 | `+12.5%` | + 성장 |
| WIN_RATE | 비율 [0,1] (저장) / % (표시) | 0.58 → `58%` | 높을수록 양호 |

---

## 5. Entity 적용 범위 매트릭스

각 metric이 어느 entity 단위에 의미 있는가.

| metric | stock | strategy | sector |
|---|:---:|:---:|:---:|
| RSI | ✅ | ❌ | ❌ |
| MACD | ✅ | ❌ | ❌ |
| STOCH | ✅ | ❌ | ❌ |
| MA20, MA60 | ✅ | ❌ | ❌ |
| BBAND | ✅ | ❌ | ❌ |
| SHARPE | ✅ | ✅ | ✅ |
| MDD | ✅ | ✅ | ✅ |
| VOL | ✅ | ✅ | ✅ |
| RETURN | ✅ | ✅ | ✅ |
| CAGR | ✅ | ✅ | ❌ |
| MOMENTUM_60D | ✅ | ✅ | ✅ |
| WIN_RATE | ❌ | ✅ | ❌ |

기술적 지표(RSI/MACD/STOCH/MA/BBAND)는 sector·strategy 단위에서 **계산 자체를 거부**한다 — 평균치 해석이 모호하고 (sector) / 가격 시계열이 아닌 equity curve이기 때문 (strategy). §6 compare_type 매트릭스와 동일.

CAGR은 sector ❌ — 섹터 시계열 자체를 만들지 않으므로 `ALL` 시작점 정의 불가. INSIGHT.md에서 "섹터 누적 수익은 RETURN(`1Y`)로 대체" 안내 (§3.3 RETURN 허용 period는 `1W / 1M / 3M / 1Y`).

---

## 6. compare_type별 허용 metric

`ROUTING.md §7 I6`의 `compare_type`에 따라 허용되는 metric.

| compare_type | 허용 metric | 비고 |
|---|---|---|
| `stock` | RSI·MACD·STOCH·MA20·MA60·BBAND·SHARPE·MDD·VOL·RETURN·CAGR·MOMENTUM_60D | WIN_RATE 제외 |
| `strategy` | SHARPE·MDD·VOL·RETURN·CAGR·WIN_RATE·MOMENTUM_60D | 기술적 지표 제외 |
| `sector` | RETURN·VOL·SHARPE·MDD·MOMENTUM_60D | 기술적 지표·CAGR·WIN_RATE 제외 |

허용 외 metric 요청 시 → `calcIndicator` 거절 + A9에 "이 metric은 X entity에 적용 불가" 명시.

---

## 7. Sector 집계 정의 (`getSectorAggregate`)

`ROUTING.md §6`에서 선언된 신규 도구의 정확한 계산.

### 7.1 산식

```
sector_metric_value = mean(metric_value_i for i in sector_members ∩ universe50)

가중 방식: 동일 가중 (단순 평균)
이유: 50종목 한정이라 시가총액 가중은 대형주 1~2개가 섹터를 대표하는 왜곡 발생.
      섹터 단위 비교의 의미를 보존하기 위해 동일 가중 채택.
```

### 7.2 입출력 계약

```
입력:
  period: enum (1W/1M/30D/3M/1Y/ALL — metric별 허용 period는 §3 참조. VOL은 30D/3M/1Y/ALL만 유효)
  metric: §6 sector 허용 목록 중 1개

출력:
  {
    "period": "3M",
    "metric": "RETURN",
    "sectors": [
      {"sector_id": "SEMI", "sector_name": "반도체", "value": 0.082, "n_members": 7},
      {"sector_id": "FIN",  "sector_name": "금융",   "value": -0.023, "n_members": 5},
      ...
    ]
  }
```

### 7.3 결측 처리

- 섹터 내 일부 종목이 결측 → 결측 종목 제외하고 평균
- 섹터 내 50% 이상 종목 결측 → 해당 섹터 결과 omitted + 면책

---

## 8. 도구 입출력 계약

`ROUTING.md §6` 도구 카탈로그의 정확한 계약.
`getSectorAggregate`는 §7.2 참조 (산식·결측 처리가 §7에 함께 묶여 있음).

### 8.1 `calcIndicator`

```
입력:
  tickers: string[]              (1~N개)
  metric:  string | string[]     (§3 13종 중 1~다수. 단수 또는 배열 모두 허용)
  period:  enum or null          (period 파라미터형 metric만; metric 배열에 period
                                  파라미터형이 섞이면 전체에 동일 period 적용 — 호출자가
                                  metric 단위로 다른 period가 필요하면 분할 호출)

출력 (단일 metric · 단일 ticker):
  {
    "ticker": "005930",
    "metric": "RSI",
    "period": null,
    "value": 67.4,             // 시점값 (마지막 거래일)
    "series": [...]            // optional, 시계열 표시용
  }

출력 (단일 metric · 다중 ticker):
  {
    "metric": "SHARPE",
    "period": "1Y",
    "values": [
      {"ticker": "005930", "value": 1.34},
      {"ticker": "000660", "value": 0.92},
      ...
    ]
  }

출력 (다중 metric — 배열 입력):
  {
    "period": "3M",
    "results": [
      {"metric": "RSI",  "values": [{"ticker": "005930", "value": 67.4}]},
      {"metric": "MDD",  "values": [{"ticker": "005930", "value": -0.18}]},
      {"metric": "VOL",  "values": [{"ticker": "005930", "value": 24.7}]}
    ]
  }
```

ROUTING §7 I1·I4의 다중 metric 호출(`calcIndicator(RSI, MDD, VOL, period=3M)`)은 위 배열 입력 형식. period 적용 불가 metric (RSI 등 비-period)은 `period` 인자를 무시.

**Metric 입력 제약**:
- `WIN_RATE`는 strategy 전용 metric이므로 `calcIndicator` (티커 기반) 입력에서 거절. `runBacktest` 출력에서만 획득 (§5 entity 매트릭스 / ROUTING §6.1 비고).
- 그 외 12종은 ticker 시계열로 계산 가능. `calcIndicator(metric=WIN_RATE)` 호출 시 → 거절 + A9에 "WIN_RATE은 strategy 전용 — 전략 추천(I2) 도구 사용" 명시.

### 8.2 `getSectorHeatmap` (시각화 전용)

```
입력:
  period: enum

출력:
  {
    "period": "1W",
    "sectors": [
      {
        "sector_id": "SEMI",
        "sector_name": "반도체",
        "return_pct": 0.034,
        "ticker_count": 7,
        "components": [
          {"ticker": "005930", "name": "삼성전자", "return_pct": 0.028},
          ...
        ]
      },
      ...
    ]
  }
```

→ W2·A4(섹터 행렬) 렌더 입력. metric 계산용으로는 사용 X.

### 8.3 `getCorrelation`

```
입력:
  tickers: string[]              ("*" 또는 빈 배열 → universe 전체)
  period:  enum

출력:
  {
    "period": "3M",
    "tickers": ["005930", "000660", ...],
    "matrix": [[1.00, 0.78, ...], [0.78, 1.00, ...], ...],   // N×N
    "method": "pearson"
  }
```

- 상관계수 방식: **Pearson** (일별 수익률 기준)
- 데이터 요구: period 일수 ≥ 30. 미만이면 결측 처리.

### 8.4 `findOutliers`

```
입력:
  scope:     enum ("universe" / "portfolio" / "sector")
  metric:    string                (RETURN / VOL / MDD / MOMENTUM_60D 권장)
  period:    enum                  (metric이 period 파라미터형이면 §3.2/§3.3 허용 period)
  threshold: float | null = null   (null이면 method별 기본값 적용 — 아래 표 참조)
  method:    enum = "zscore"       ("zscore" / "mad" / "iqr")
  tickers:   string[] = null       (scope=portfolio 시 필수. n_scope<5는 거절 X — 아래 "안전값" 참조)
  sector_id: string | null = null  (scope=sector 시; null이면 모든 섹터 반복)

출력:
  {
    "scope": "universe",
    "metric": "MDD",
    "period": "3M",
    "method": "zscore",
    "threshold": 2.0,
    "groups": [
      {
        "sector_id": null,        // scope=universe/portfolio면 null, scope=sector면 섹터별
        "sector_name": null,
        "n_scope": 48,            // 결측 제외 후 표본 크기
        "mean": -0.087,
        "stdev": 0.062,
        "outliers": [
          {"ticker": "035420", "value": -0.32, "z_score": -2.41, "sector": "IT"},
          ...
        ]
      },
      ...
    ]
  }

method별 산식 및 threshold 의미:

| method | 산식 | threshold 의미 | threshold 기본값 |
|---|---|---|---|
| `zscore` | `z = (value − mean) / stdev` | `\|z\| ≥ threshold`이면 이상치 | 2.0 |
| `mad` | `m = \|value − median\| / (1.4826 × MAD)` | `m ≥ threshold`이면 이상치 (z-score 동등) | 2.5 |
| `iqr` | Tukey: `value < Q1 − k·IQR` 또는 `value > Q3 + k·IQR` | `k = threshold` (Tukey multiplier) | 1.5 |
```

- **scope 기준**:
  - `universe`: 50종목 전체 분포에서 이상치
  - `portfolio`: 입력 tickers 분포에서 이상치 (ROUTING §5.2의 I4 cardinality `≥ 2`만 보장. `n_scope<5`는 아래 안전값으로 처리)
  - `sector`: 섹터 내 분포에서 이상치. `sector_id` 지정 시 단일 섹터, null이면 모든 섹터별 반복.

- **소표본·degenerate 안전값**:
  - `n_scope < 5` → 해당 그룹 outliers=[] + 경고 플래그 `"insufficient_sample"` (50종목 universe도 method=zscore 시 정규성 가정이 약하므로 method=mad 권장)
  - `stdev == 0` (zscore) / `MAD == 0` (mad) / `IQR == 0` (iqr) → outliers=[] + §11 T6 트리거 ("이상치 없음 — 분포 동일")
  - 모든 값 결측 → 해당 그룹 omit + §11 T5

---

## 9. W5 5축 레이더 산식 (전략 비교)

`WIDGETS.md`의 W5 (전략 5축 레이더 톱3)와 I2/I6 strategy 답변에서 사용.

### 9.1 5개 축 정의

`WIDGETS.md §1` W5 정의 및 `glossary.md §5`와 동일 5축. `runBacktest` 출력의 `cagr·sharpe·mdd·winRate·turnover`에 1:1 대응.

| 축 | metric | 정규화 방향 |
|---|---|---|
| **수익성** | `CAGR` | 높을수록 좋음 → 정방향 |
| **위험관리** | `MDD` (절대값) | 작을수록 좋음 → **역방향 (1 − norm)** |
| **위험조정** | `SHARPE` | 높을수록 좋음 → 정방향 |
| **꾸준함** | `WIN_RATE` | 높을수록 좋음 → 정방향 |
| **회전율** | `turnover` | 낮을수록 좋음 (거래비용 부담) → **역방향 (1 − norm)** |

#### `turnover` 산식 (W5 회전율 축 입력)

Morningstar/Bogleheads 표준 펀드 turnover ratio 정의 채택:

```
turnover_annual = min(total_buy_value, total_sell_value) / avg_portfolio_value × (252 / 기간 거래일 수)
```

- **단위**: 무차원, 연환산 회전 비율 (예: 0.5 = 연 50% 회전, 4.2 = 연 4.2배 회전)
- **해석**: ≤0.5 저회전(장기 보유), 0.5~2.0 중회전, ≥4.0 고회전(거래비용 부담 큼)
- **`min(buy, sell)` 채택 이유**: 매수+매도 총합 방식은 단순 리밸런싱을 2배로 과대계상함. 펀드 회전율은 일관되게 작은 쪽을 사용 (Morningstar Methodology, Bogleheads Wiki).
- **출처**: `runBacktest`의 `turnover` 출력값 (SSoT, §3 도입부). ANALYSIS 재계산은 검증용.

### 9.2 정규화

```
전략 풀(top3 또는 비교 대상 N개, N ≥ 2) 내에서 min-max:

normalized_x = (x - min_pool) / (max_pool - min_pool)   ∈ [0, 1]

위험관리 축: 1 − normalized(|MDD|)
회전율 축:   1 − normalized(turnover)
```

**Degenerate 안전값** (분모 0 / 풀 크기 작음 처리):

- `max_pool == min_pool` (모든 전략의 해당 축 값이 동일) → 해당 축은 일괄 `0.5` 부여 (중립)
- `pool_size N == 1` → 정규화 불가. 절대 raw 값을 표시하되 W5 레이더가 아닌 단일 축 카드(A3)로 폴백
- `pool_size N == 2` → 정규화 가능하지만 한 전략은 항상 `0.0`, 다른 하나는 `1.0`이 되어 의미 약함 → A9에 "비교 풀이 작아 상대 위치 신뢰도 낮음" 면책 (`§11 T11`)

### 9.3 출력 형식

```
{
  "strategy_id": "momentum_60d",
  "axes": {
    "수익성": 0.78,
    "위험관리": 0.62,
    "위험조정": 0.85,
    "꾸준함": 0.55,
    "회전율": 0.41
  },
  "raw": {
    "CAGR": 0.124, "MDD": -0.18, "SHARPE": 1.42, "WIN_RATE": 0.55, "turnover": 0.85
  },
  "pool_size": 3,
  "degenerate_axes": []   // ["회전율"]처럼 분모 0이라 0.5로 채운 축 목록
}
```

---

## 10. 결측·데이터 부족 처리

### 10.1 결측 분류

| 케이스 | 처리 |
|---|---|
| **단발 결측** (≤5거래일 연속) | 직전 종가 forward-fill |
| **장기 결측** (>5거래일 연속) | 해당 metric 계산 거부, 면책 트리거 |
| **거래정지/관리종목** | universe에서 제외 표기 + 면책 |
| **신규 상장** (period 미달) | 가용 데이터로만 계산 + "데이터 부족" 플래그 |
| **period 절반 미만 데이터** | 계산 거부 |
| **분모 0 가능성** (RSI의 avg_loss=0 등) | 정의된 안전값 (RSI=100 등) |

### 10.2 적용 우선순위 (충돌 시)

§10.1 케이스가 한 종목·기간에 동시 적용될 수 있다 (예: 1W=5거래일 period에서 3일 결측 → "≤5일 ffill"과 "period 절반 미만 거부"가 모두 후보). 다음 순서로 결정:

```
1. universe 외 종목 → R-6 (ROUTING.md §8) — 면책·재분류 우선
2. 거래정지/관리종목 → universe에서 제외 표기 + 면책 (분석 자체 미수행)
3. 신규 상장 + period 미달 → 가용 데이터로만 계산, 장기 metric (CAGR·1Y) 거부
4. period 내 원본 유효 관측치 비율 < 50% → 계산 거부 (forward-fill 적용 전)
5. 단발 결측 (≤5거래일 연속) → 직전 종가 forward-fill
6. 장기 결측 (>5거래일 연속) → 계산 거부, 면책
7. 분모 0 (RSI avg_loss=0 등) → 정의된 안전값 (RSI=100)
```

**핵심**: forward-fill은 "원본 유효 관측치 ≥ 50%" 조건을 통과한 후에만 적용. ffill로 결측을 채워서 50% 조건을 충족시키지 않는다.

### 10.3 응답 차단·축약 규칙

```
A: 모든 metric 결측    → 도구 호출 결과를 답변에 포함 X. A9에 "데이터 부족" 명시.
B: 일부 metric 결측    → 가능한 metric만 표시. 결측 metric은 A9에서 "데이터 부족으로 제외" 명시.
C: 단일 종목만 결측    → 다른 종목 결과는 정상 표시. 해당 종목만 결측 표기.
D: 신규 상장 부분 데이터 → 데이터 시작일을 차트에 명시. CAGR·1Y 같은 장기 metric은 거부.
E: 분봉 결측           → 일봉으로 폴백. A9에 "분봉 데이터 부족, 일봉 기준" 명시.
```

---

## 11. 정량 면책 트리거 조건

`INSIGHT.md`의 면책 문구를 발생시키는 정량 조건. (문구 자체는 INSIGHT.md에서 확정.)

| 트리거 ID | 조건 | 트리거되는 면책 종류 |
|---|---|---|
| **T1** | period 미달로 metric 거부 | "데이터 부족" |
| **T2** | SHARPE·MDD·VOL 계산 시 r_f=0%, 거래비용=0% 가정 | "r_f=0% 가정 — 실제 무위험수익(2026-04-26 기준 한국 단기금리 약 2.5~3%, KOFR/CD91 등) 차감 대비 SHARPE가 높게 표시될 수 있음. 거래비용 미반영." |
| **T3** | `compare_type=sector` 또는 sector 평균 metric 사용 | "섹터 평균은 50종목 universe 내 동일 가중 집계입니다 (ROUTING §7 I6 sector + §10 면책 매핑)" |
| **T4** | period=ALL이고 종목별 데이터 길이가 다름 | "비교 종목 간 기간 불일치" |
| **T5** | 결측 종목이 응답에 포함됨 | "X 데이터 결측으로 제외" |
| **T6** | scope outliers 결과가 0개 / stdev=0 | "이상치 없음 — 정상 분포 또는 분포 동일" |
| **T7** | 백테스트 결과의 거래 수 < 30 | "통계 신뢰성 부족" |
| **T8** | 분봉 폴백 발생 | "일봉 기준 분석" |
| **T9** | ticker 후보가 모두 universe 외 (R-6 전체 적용) | "분석 범위 외 — 50종목 universe 한정" → ROUTING §8 R-6에 의해 I7 강제 재분류 |
| **T10** | ticker 후보 일부가 universe 외 (R-6 부분 적용) | "X·Y는 분석 범위 외 종목으로 제외" |
| **T11** | W5 비교 풀 N ≤ 2 / degenerate 축 발생 | "비교 풀이 작아 상대 위치 신뢰도 낮음" (`§9.2`) |

---

## 12. 단위 변환·정규화 규칙

- **% 표기**: 0.087 → "+8.7%" (소수점 1자리)
- **무차원**: SHARPE 1.42 → "1.42" (소수점 2자리)
- **가격**: 78500 → "78,500원" (천 단위 콤마)
- **음수**: 빨강 + "−" (마이너스 부호 명시)
- **0 근사**: |x| < 0.0005 → "≈0%"

VISUALIZATION.md에서 컬러·강조 규칙 추가 정의.

---

## 13. 검증 (Sanity Checks)

구현 시 다음 검증을 자동으로 거친다.

| ID | 검증 | warning 임계 | reject 임계 |
|---|---|---|---|
| **V1** | RSI ∈ [0, 100] | — | 범위 외 → 거부 |
| **V2** | MDD ≤ 0 | — | 부호 양수 → 거부 |
| **V3** | SHARPE 합리성 | `\|x\| > 5` (데이터 점검) | `\|x\| > 10` (계산 거부) |
| **V4** | RETURN 합리성 (period별) | 1Y `\|x\| > 3` / 3M `\|x\| > 1.5` / 1M `\|x\| > 1.0` / 1W `\|x\| > 0.5` (점검) | 임계 2배 초과 (거부) |
| **V5** | 상관계수 행렬 대각선 = 1.00 ± 1e-6 | — | 계산 버그 → 거부 |
| **V6** | 모든 sector aggregate의 n_members > 0 | n_members=0 → omit | — |
| **V7** | VOL_ANN ≥ 0 및 < 5.0 (500%) | `> 1.0` (100% 초과 점검) | 임계 초과 → 거부 |
| **V8** | WIN_RATE ∈ [0, 1] | — | 범위 외 → 거부 (단위 혼동 감지) |

warning은 로그·관측만 남기고 결과는 반환. reject는 해당 metric을 응답에서 제외하고 §11 T1 또는 T5 트리거.

---

## 관련 문서

- `ROUTING.md §6` — 도구 카탈로그 (calcIndicator·getSectorAggregate·getSectorHeatmap·getCorrelation·findOutliers)
- `ROUTING.md §6.1` — metric 13종 카탈로그 (본 문서 §3과 1:1 대응)
- `ROUTING.md §5.3` — 의도별 metric 기본값
- `INSIGHT.md` (예정) — 면책 문구 확정 (본 문서 §11 트리거 ID 사용)
- `VISUALIZATION.md` (예정) — 색·강조 규칙 (본 문서 §12 단위 표시 기반)
- `WIDGETS.md` — 위젯 정의 (W5 5축 레이더 본 문서 §9 산식 사용)
- `glossary.md` — 용어 통일
- `decisions/ADR-003-50종목-universe-한정.md` — universe 가정 근거
- `decisions/ADR-004-데이터-스냅샷-정책.md` — 스냅샷 데이터 정책
