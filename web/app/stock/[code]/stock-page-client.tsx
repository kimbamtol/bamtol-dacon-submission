"use client";

/**
 * StockPageClient — /stock/[code] 페이지 client shell.
 *
 * - quote header 통화 토글 (USD ↔ KRW) 상태 보유
 * - 헤더 + StockDetailClient 모두에 displayCurrency 전파
 * - native가 KRW(한국 주식)면 토글 미노출
 */

import { useEffect, useState } from "react";
import { WatchlistButton } from "@/app/components/watchlist-button";
import type { Currency } from "@/lib/data/stock-meta";
import { StockDetailClient } from "./stock-detail-client";

const STORAGE_DISPLAY_CURRENCY = "stock-display-currency";

export type StockEntryProp = {
  code: string;
  name: string;
  market: string;
  sector: string;
  currency: Currency;
};

export type StockQuoteProp = {
  price: number;
  prevClose: number;
  date: string;
  source: "db" | "fixture" | "none";
};

type Props = {
  entry: StockEntryProp;
  quote: StockQuoteProp;
  /** USD/KRW 환율 (1 USD = N KRW). currency==='KRW'면 무시. */
  fxRate: number;
};

function convertPrice(value: number, native: Currency, display: Currency, fxRate: number): number {
  if (native === display) return value;
  if (native === "USD" && display === "KRW") return value * fxRate;
  if (native === "KRW" && display === "USD") return fxRate ? value / fxRate : value;
  return value;
}

function formatDisplay(value: number, display: Currency): string {
  if (display === "KRW") {
    return `${value.toLocaleString("ko-KR", { maximumFractionDigits: 0 })}원`;
  }
  // USD: 큰 자산(BTC 등)은 정수, 작은 자산은 2자리
  return value >= 1000
    ? `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
    : `$${value.toFixed(2)}`;
}

export function StockPageClient({ entry, quote, fxRate }: Props) {
  const native = entry.currency;
  const [displayCurrency, setDisplayCurrency] = useState<Currency>(native);

  // localStorage hydrate (mount 1회). KRW 종목은 토글 자체가 없으니 스킵.
  useEffect(() => {
    if (native !== "USD") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_DISPLAY_CURRENCY);
      if (raw === "USD" || raw === "KRW") setDisplayCurrency(raw);
    } catch {
      // ignore
    }
  }, [native]);

  const change = quote.price - quote.prevClose;
  const changePct = quote.prevClose ? (change / quote.prevClose) * 100 : 0;
  const tone = change > 0 ? "pos" : change < 0 ? "neg" : "neu";
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";

  const dispPrice = convertPrice(quote.price, native, displayCurrency, fxRate);
  const dispPrev = convertPrice(quote.prevClose, native, displayCurrency, fxRate);
  const dispChange = convertPrice(Math.abs(change), native, displayCurrency, fxRate);

  const sourceLabel =
    quote.source === "db"
      ? "KIS Open API"
      : quote.source === "fixture"
      ? "대체 산출 데이터"
      : "데이터 없음";

  function toggleCurrency() {
    const next: Currency = displayCurrency === "USD" ? "KRW" : "USD";
    setDisplayCurrency(next);
    try {
      window.localStorage.setItem(STORAGE_DISPLAY_CURRENCY, next);
    } catch {
      // ignore
    }
  }

  // 함수 사용처: 헤더 + StockDetailClient (chart 통화 변환)
  // 환율 정보는 native==='USD' && displayCurrency==='KRW'일 때만 의미 있음.
  // KRW 자산 (한국 주식) 은 displayCurrency가 항상 KRW로 고정.

  return (
    <main className="stock-page">
      <section className="card quote-header">
        <div className="quote-top">
          <div className="quote-name-block">
            <h1 className="quote-name">{entry.name}</h1>
            <span className="quote-code">{entry.code}</span>
            <span className={`quote-market m-${entry.market.toLowerCase()}`}>
              {entry.market}
            </span>
            <span className="quote-sector">{entry.sector || "—"}</span>
          </div>
          <div className="quote-price-block">
            <div className="quote-price-row">
              <div className="quote-price num">
                {formatDisplay(dispPrice, displayCurrency)}
              </div>
              {native === "USD" && (
                <button
                  type="button"
                  className="currency-toggle"
                  onClick={toggleCurrency}
                  title={`현재 ${displayCurrency} 표시 — 클릭으로 전환`}
                  aria-label="통화 전환"
                >
                  {displayCurrency === "USD" ? "→ ₩" : "→ $"}
                </button>
              )}
            </div>
            <div className={`quote-change ${tone}`}>
              <span className="num">
                {sign}{formatDisplay(dispChange, displayCurrency)}
              </span>
              <span className="num">
                ({sign}{Math.abs(changePct).toFixed(2)}%)
              </span>
            </div>
            <WatchlistButton code={entry.code} name={entry.name} />
          </div>
        </div>
        <div className="quote-meta">
          <span>전일 종가 {quote.prevClose ? formatDisplay(dispPrev, displayCurrency) : "—"}</span>
          <span>·</span>
          <span>거래일 기준 {quote.date}</span>
          <span>·</span>
          <span>출처 {sourceLabel}</span>
          {native === "USD" && displayCurrency === "KRW" && (
            <>
              <span>·</span>
              <span className="dim">환율 {fxRate.toFixed(2)} KRW/USD</span>
            </>
          )}
        </div>
      </section>

      <StockDetailClient
        stockCode={entry.code}
        stockName={entry.name}
        sector={entry.sector}
        nativeCurrency={native}
        displayCurrency={displayCurrency}
        fxRate={fxRate}
      />
    </main>
  );
}
