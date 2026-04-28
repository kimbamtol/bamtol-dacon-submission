"use client";

/**
 * "오늘의 시장 이상징후" 알럿 카드 — 4 룰 그룹.
 *
 * SSR initial fetch 결과를 prop으로 받아 첫 렌더에 즉시 표시.
 * 룰별 그룹: RSI 과매도 / 거래량 폭증 / 30일 신저점 / 시장 대비 괴리.
 * 종목 클릭 → /stock/[code]?alert=<type>.
 */

import Link from "next/link";
import {
  anomalyLabel,
  type AnomaliesResult,
  type AnomalyHit,
  type AnomalyType,
} from "@/lib/market/anomalies-types";

const TYPE_ORDER: AnomalyType[] = [
  "rsi_oversold",
  "volume_spike",
  "drawdown_low",
  "market_alpha",
];

const TYPE_TONE: Record<AnomalyType, string> = {
  rsi_oversold: "neg",
  volume_spike: "warn",
  drawdown_low: "neg",
  market_alpha: "info",
};

const TYPE_HINT: Record<AnomalyType, string> = {
  rsi_oversold: "RSI(14) < 30 — 과매도 구간",
  volume_spike: "거래량 ≥ 직전 20일 평균의 2배",
  drawdown_low: "최근 30일 신저점 갱신 + 당일 하락",
  market_alpha: "자기 시장 벤치마크 대비 |α| ≥ 5%p",
};

type Props = {
  initial: AnomaliesResult | null;
};

export function AnomaliesCard({ initial }: Props) {
  if (!initial) {
    return (
      <div className="bt-error">⚠ 이상징후 탐지 결과를 불러오지 못했습니다.</div>
    );
  }

  const { groups, totalHits, uniqueCodeCount, asOf } = initial;

  if (totalHits === 0) {
    return (
      <div className="anomaly-empty">
        <strong>오늘 50종목 기준 주요 이상징후 없음.</strong>
        <span className="dim"> 4 룰 (RSI 과매도 / 거래량 폭증 / 신저점 / 시장 괴리) 모두 0건.</span>
      </div>
    );
  }

  return (
    <div className="anomaly-body">
      <div className="anomaly-meta dim">
        총 {totalHits}건 ({uniqueCodeCount}종목 중복 제거) · 기준일 {asOf ?? "—"} ·
        4 룰 자동 탐지 · 셀 클릭 시 종목 페이지 이동
      </div>
      <div className="anomaly-grid">
        {TYPE_ORDER.map((t) => {
          const hits = groups[t];
          return <AnomalyGroup key={t} type={t} hits={hits} />;
        })}
      </div>
    </div>
  );
}

function AnomalyGroup({ type, hits }: { type: AnomalyType; hits: AnomalyHit[] }) {
  return (
    <div className={`anomaly-group anomaly-group-${TYPE_TONE[type]}`}>
      <div className="anomaly-group-head">
        <span className="anomaly-group-name">{anomalyLabel(type)}</span>
        <span className="anomaly-group-count num">{hits.length}건</span>
      </div>
      <div className="anomaly-group-hint dim">{TYPE_HINT[type]}</div>
      {hits.length === 0 ? (
        <div className="anomaly-group-empty muted">발생 없음</div>
      ) : (
        <ul className="anomaly-list">
          {hits.slice(0, 8).map((h) => (
            <li key={h.code} className="anomaly-row">
              <Link
                href={`/stock/${h.code}?alert=${type}`}
                className="anomaly-link"
              >
                <span className="anomaly-name">{h.name}</span>
                <span className="dim anomaly-market">{h.market}</span>
              </Link>
              <span className="anomaly-detail dim">{h.detail}</span>
            </li>
          ))}
          {hits.length > 8 && (
            <li className="anomaly-row dim">+ {hits.length - 8} 건 더…</li>
          )}
        </ul>
      )}
    </div>
  );
}
