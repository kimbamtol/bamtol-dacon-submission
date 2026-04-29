# 02 — 지표 계산 규칙 (메트릭 공식표)

모든 메트릭의 단일 진실원. **성과 13종 + 리스크 4종**.

---

## A. 성과 메트릭 13종 (StockNote engine)

`engine/app/backtest/metrics.py` · NumPy. 출력 = `engine.metrics.*`

| 메트릭 | 공식 | 단위 | 비고 |
|---|---|---|---|
| **total_return** | `(final_capital − initial_capital) / initial_capital` | 비율 (0.1 = 10%) | 수수료·세금 반영 |
| **CAGR** | `(final/initial)^(1/years) − 1` | 비율 (annualized) | years = 일수/252 |
| **max_drawdown (MDD)** | `max((peak − trough) / peak)` over equity curve | 비율 (양수, 손실 측) | UI 표기 시 `−15%` 등 음수 |
| **sharpe_ratio** | `mean(daily_ret) / std(daily_ret) × √252` | 무차원 (annualized) | risk-free rate = 0 가정 |
| **sortino_ratio** | `mean(daily_ret) / downside_std × √252` | 무차원 | downside_std = neg returns만 |
| **win_rate** | `winning_cycles / total_cycles` | 비율 (0~1) | 사이클 = BUY → SELL pair |
| **profit_loss_ratio** | `avg_win / avg_loss` | 무차원 | 손실의 절대값 사용 |
| **total_trades** | trade 횟수 (BUY + SELL 합) | 정수 | |
| **winning_trades** | 수익 sell 횟수 | 정수 | |
| **losing_trades** | 손실 sell 횟수 | 정수 | |
| **initial_capital** | 시작 자본 | 통화 | KRW or USD |
| **final_capital** | 종료 자본 (잔여 현금 + 보유 평가) | 통화 | |
| **alpha** | `strategy_return − baseline_return` | 비율 (%p) | engine baseline = "첫 거래일 open 매수" |

---

## B. 리스크 메트릭 4종 (web 후처리)

`web/lib/backtest/risk-metrics.ts` · TypeScript. engine 변경 X.

### 1. VaR 95% / VaR 99% — Historical 1-day Value at Risk

**정의**: 전략 일별 returns 분포의 5%/1% percentile (선형 보간).

```
returns = simpleReturns(equity_curve)        # r_t = (E_t − E_{t-1}) / E_{t-1}
sorted_asc = sort(returns)
VaR_95 = percentile(sorted_asc, 0.05)        # 음수 (손실 측)
VaR_99 = percentile(sorted_asc, 0.01)        # 더 극단 (음수)
```

**해석**: "하위 5% 일수익률". 확률 보장 X — 과거 분포 기반.

### 2. Beta — vs 시장 벤치마크

**정의**: `cov(strat_ret, bench_ret) / var(bench_ret)`.

```
intersection: strat_curve와 bench_bars의 date 교집합만 사용 (forward-fill 금지)
strat_ret = simpleReturns(intersected strat values)
bench_ret = simpleReturns(intersected bench closes)
β = covariance(strat_ret, bench_ret) / variance(bench_ret)        # n-1 분모
```

- β = 1: 시장과 동일 변동
- β > 1: 시장보다 변동 큼
- β < 1: 시장보다 변동 작음
- β < 0: 시장과 역방향

### 3. Jensen α (시장보정 α)

**정의**: 시장 변동(β × 시장수익률)을 제거한 초과 수익.

```
strat_total = (strat[last] − strat[0]) / strat[0]      # 전체 기간 누적
bench_total = (bench[last] − bench[0]) / bench[0]
α_jensen = strat_total − β × bench_total
```

UI 라벨: **"시장보정 α (vs KOSPI/S&P 500)"** — 단순 α (vs B&H)와 구분.

### 4. 가드 / 정합성

- 데이터 부족 가드: aligned bars < `MIN_BARS=60` → 모두 `null`.
- variance = 0 (분산 없음) → β = `null`.
- NaN/Infinity 검출 시 모두 `null`.

---

## C. 자산군별 벤치마크 자동 선택

| 자산군 | 종목 시장 | 벤치마크 |
|---|---|---|
| `korea-equity` | KOSPI | KOSPI 종합지수 |
| `korea-equity` | KOSDAQ | KOSDAQ 종합지수 |
| `us-equity` | NASDAQ | S&P 500 |
| `fx` | (stub) | DXY (미구현) |

→ web route `/api/backtest/run` 응답의 `risk.benchmark` 필드에 표기.

---

## D. baseline 정의 (web 측)

**기준선 = "시작일 close 매수 → 종료일 close 매도" 단순 1 거래.**

`web/lib/backtest/baseline.ts` · 자산군별 fee profile 적용.

```
shares = floor(initial_capital / (P0 × (1 + commission)))
buy_cost = shares × P0 + buy_commission
residual_cash = initial_capital − buy_cost

sell_amount = shares × PN
sell_net = sell_amount − sell_commission − sell_tax
final = sell_net + residual_cash

baseline_return = (final − initial_capital) / initial_capital
```

**alpha %p (기준선 대비)** = `(strategy_return − baseline_return) × 100`

---

## E. 메트릭 출처 단일 진실원

| 메트릭 | 출처 | 변경 시 |
|---|---|---|
| 성과 13종 | StockNote engine `calculate_metrics()` Python/NumPy | engine 변경 |
| 리스크 4종 | web `lib/backtest/risk-metrics.ts` | web 변경 (engine 무관) |
| baseline | web `lib/backtest/baseline.ts` | 어댑터 fee profile 자동 |

→ ADR-007 결정: 메트릭 단일 진실 소스 = StockNote Python/NumPy. Web은 보조 추가만.
