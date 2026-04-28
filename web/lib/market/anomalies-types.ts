/**
 * anomalies — client에서 import 가능한 type만. server-only 의존 없음.
 */

export type AnomalyType =
  | "rsi_oversold"
  | "volume_spike"
  | "drawdown_low"
  | "market_alpha";

export type AnomalyHit = {
  code: string;
  name: string;
  sector: string;
  market: "KOSPI" | "KOSDAQ";
  type: AnomalyType;
  value: number;
  detail: string;
  strength: number;
};

export type AnomaliesResult = {
  groups: Record<AnomalyType, AnomalyHit[]>;
  uniqueCodeCount: number;
  totalHits: number;
  asOf: string | null;
  generatedAt: string;
};

const ANOMALY_LABEL: Record<AnomalyType, string> = {
  rsi_oversold: "RSI 과매도",
  volume_spike: "거래량 폭증",
  drawdown_low: "30일 신저점",
  market_alpha: "시장 대비 괴리",
};

export function anomalyLabel(t: AnomalyType): string {
  return ANOMALY_LABEL[t];
}
