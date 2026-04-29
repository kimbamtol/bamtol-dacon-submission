/**
 * /backtesting baseline 계산 — "시작일 close 매수 → 종료일 close 매도" 단순 1 거래.
 *
 * StockNote engine `BacktestConfig` 기본 상수와 정확히 일치:
 *   - commission_rate = 0.00015 (매수·매도 양방향)
 *   - tax_rate        = 0.0018  (매도만)
 *
 * engine `execution.py:80`:
 *   commission = amount * commission_rate
 *   tax        = amount * tax_rate (SELL only)
 * 여기서 amount = price * quantity.
 *
 * slippage는 baseline에 적용하지 않는다 (open/close 단순 매매라 의미 없음).
 */

import type { BaselineResult } from "./live-types";

/** 한국 KIS 기본 — 어댑터 안 받을 때 fallback. */
const DEFAULT_COMMISSION_RATE = 0.00015;
const DEFAULT_TAX_RATE = 0.0018;

export type BaselineInput = {
  /** 초기 자본 (자산군 통화). */
  initialCapital: number;
  /** 시작일 close. */
  buyPrice: number;
  /** 종료일 close. */
  sellPrice: number;
  /** 자산군별 수수료/세금 (어댑터에서 주입). 미지정시 한국 KIS 기본. */
  commissionRate?: number;
  taxRate?: number;
};

export function computeBaseline({
  initialCapital,
  buyPrice,
  sellPrice,
  commissionRate = DEFAULT_COMMISSION_RATE,
  taxRate = DEFAULT_TAX_RATE,
}: BaselineInput): BaselineResult {
  // 매수 가능 최대 주수 = floor(K / (P0 * (1 + commission)))
  // ↳ 1주당 실비용 = 가격 + 수수료. 잔돈 발생.
  const grossPerShare = buyPrice * (1 + commissionRate);
  const shares = Math.floor(initialCapital / grossPerShare);

  const buyAmount = shares * buyPrice;
  const buyCommission = buyAmount * commissionRate;
  const buyCost = buyAmount + buyCommission;
  const residualCash = initialCapital - buyCost;

  const sellAmount = shares * sellPrice;
  const sellCommission = sellAmount * commissionRate;
  const sellTax = sellAmount * taxRate;
  const sellNet = sellAmount - sellCommission - sellTax;

  const finalCapital = sellNet + residualCash;
  const totalReturn =
    initialCapital > 0 ? (finalCapital - initialCapital) / initialCapital : 0;

  return {
    buyPrice,
    sellPrice,
    shares,
    buyAmount,
    buyCommission,
    sellCommission,
    sellTax,
    residualCash,
    finalCapital,
    totalReturn,
    // 일별 곡선은 호출자가 OHLCV 윈도우와 함께 채운다 (route.ts).
    curve: [],
  };
}
