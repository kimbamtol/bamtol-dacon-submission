/**
 * /strategies — 전략 비교 풀 페이지 (ADR-007 Phase A).
 *
 * 자체 백테스트 엔진으로 사전 계산된 백테스트 결과(`lib/backtest/results.json`)를
 * 노출한다. URL 쿼리(?preset=&code=)로 선택. 라이브 호출은 후속 단계에서.
 */

import Link from "next/link";
import { findByCode, UNIVERSE } from "@/lib/routing/universe";
import {
  getRankingSorted,
  getStrategyDetail,
  getStrategyTable,
  getSummary,
} from "@/lib/backtest/results";
import { isOk, type Trade, type EquityPoint } from "@/lib/backtest/types";
import { computeRiskMetrics, type RiskMetrics } from "@/lib/backtest/risk-metrics";
import { getMarketIndexSlice } from "@/lib/data/snapshot";
import { StrategyCharts } from "./charts-client";
import { StrategyChatPanel } from "./chat-panel";
import { CustomBuilder } from "./custom-builder";
import { getAllGridRankings } from "@/lib/strategy-tuning/grid-data";

export const dynamic = "force-dynamic";

type SP = { preset?: string; code?: string };

type PageProps = {
  searchParams: Promise<SP>;
};

function fmtPct(n: number, frac = 2): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${(Math.abs(n) * 100).toFixed(frac)}%`;
}
function fmtNum(n: number, frac = 2): string {
  return n.toFixed(frac);
}
function fmtKrw(n: number): string {
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}

// 리스크 메트릭 모듈 캐시 — cached results.json 정적 → key별 1회 계산.
// cache key에 generated_at 포함 → precompute 재실행 시 자동 무효화 (Codex R1 Q2).
const RISK_CACHE = new Map<string, RiskMetrics>();
function cachedRisk(
  presetKey: string,
  code: string,
  curve: EquityPoint[],
  generatedAt: string,
): RiskMetrics {
  const k = `${generatedAt}|${presetKey}|${code}`;
  const hit = RISK_CACHE.get(k);
  if (hit) return hit;
  // 종목 시장에 맞는 벤치마크 (KOSDAQ 종목 → KOSDAQ).
  const meta = findByCode(code);
  const indices = getMarketIndexSlice("ALL");
  const benchLabel = meta?.market === "KOSDAQ" ? "KOSDAQ" : "KOSPI";
  const benchBars = benchLabel === "KOSDAQ" ? indices.kosdaq : indices.kospi;
  const r = computeRiskMetrics(curve, benchBars, benchLabel);
  RISK_CACHE.set(k, r);
  return r;
}

export default async function StrategiesPage({ searchParams }: PageProps) {
  const summary = getSummary();
  const ranking = getRankingSorted("avg_sharpe");
  const sp = await searchParams;
  const presetKey = sp.preset && summary.presets.some((p) => p.key === sp.preset)
    ? sp.preset
    : ranking[0]?.key;
  const tableData = presetKey ? getStrategyTable(presetKey) : null;
  const okRows = (tableData?.rows ?? []).filter((r) => isOk(r.metrics));
  const code = sp.code && okRows.some((r) => r.code === sp.code)
    ? sp.code
    : okRows[0]?.code;
  const detail = presetKey && code ? getStrategyDetail(presetKey, code) : null;
  // 리스크 메트릭 (web 후처리, vs KOSPI). cached results.json strategy_curve는 정적이라
  // 모듈 레벨 캐시 안전. 첫 진입만 계산.
  const risk: RiskMetrics | null =
    detail && isOk(detail)
      ? cachedRisk(presetKey!, code!, detail.equity_curve, summary.generated_at)
      : null;

  const generatedDate = summary.generated_at.slice(0, 10);

  const presetKeys = summary.presets.map((p) => p.key);
  const universeCodes = UNIVERSE.map((u) => u.code);
  const codeMeta = code ? findByCode(code) : null;
  const gridRankings = getAllGridRankings();

  return (
    <main className="strategies-page strategies-grid">
      <div className="strategies-main">
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">BTS</span>전략 비교 — 백테스트 결과
          </div>
          <div className="card-meta strategies-meta">
            <span className="cached-badge" title="시뮬레이션 결과 (사전 계산)">cached</span>
            <span>·</span>
            <span>생성 {generatedDate}</span>
            <span>·</span>
            <span>
              {summary.start_date} ~ {summary.end_date}
            </span>
            <span>·</span>
            <span>선정 {summary.universe_count}종목 × 전략 {summary.preset_count}</span>
            <span>·</span>
            <span>초기자본 {fmtKrw(summary.initial_capital)} KRW</span>
          </div>
        </div>
        <div className="muted">
          사전 계산 결과 — 자체 백테스트 엔진(이벤트 드리븐, 한국 시장 룰: ±30%
          가격 제한, 호가 단위, 수수료 {fmtPct(summary.commission_rate, 4)}, 세금{" "}
          {fmtPct(summary.tax_rate, 3)})으로 사전 계산. 라이브 백테스트는 후속 단계에서.
          기준선(단순 보유=동일 종목 1주차 매수 후 1년 보유)과 alpha 비교 포함.
        </div>
        <div className="strategies-disclaimer">
          ⚠ <strong>데이터 한계 안내</strong> — 본 페이지의 결과는 KIS Open API 1년치
          OHLCV <strong>스냅샷</strong> 기반 시뮬레이션입니다 (데이터 정책). 일부 종목의 가격
          궤적이 비현실적일 수 있어(예: 005930 1Y +318% 등) 기준선(단순 보유)
          수익률이 매우 높게 나타나기도 합니다. 결과는 <strong>전략 간 상대 비교</strong>{" "}
          용도로만 해석하세요. 실거래 비용·시장 충격·수정주가 정합성·세금 정책 변화는
          미반영. <strong>본 정보는 투자 자문이 아닙니다.</strong>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">RANK</span>전략 랭킹 (50종목 평균)
          </div>
          <div className="card-meta">샤프 비율 내림차순 · 클릭 시 종목별 상세</div>
        </div>
        <div className="strategy-rank-table">
          <div className="strategy-rank-row head dim">
            <span>순위</span>
            <span>전략</span>
            <span style={{ textAlign: "right" }} title="Sharpe = (전략 1Y 수익률 − r_f) / 변동성 · r_f = 0% 가정 · 일수익률 기반 σ × √252">평균 샤프<sup className="num dim" style={{ marginLeft: 2, fontSize: 10 }}>?</sup></span>
            <span style={{ textAlign: "right" }}>평균 수익률</span>
            <span style={{ textAlign: "right" }}>평균 MDD</span>
            <span style={{ textAlign: "right" }}>승률</span>
            <span style={{ textAlign: "right" }} title="α = 전략 1Y 수익률 − Buy & Hold 1Y 수익률 (단순 보유 기준 초과수익)">α (vs B&amp;H)<sup className="num dim" style={{ marginLeft: 2, fontSize: 10 }}>?</sup></span>
          </div>
          {ranking.map((r, i) => {
            const active = r.key === presetKey;
            return (
              <Link
                key={r.key}
                href={`/strategies?preset=${r.key}`}
                className={`strategy-rank-row strategy-rank-link${active ? " is-active" : ""}`}
              >
                <span className="rank-num num">{i + 1}</span>
                <span className="rank-name">
                  {r.preset?.name ?? r.key}
                  <span className="rank-key num dim">{r.key}</span>
                </span>
                <span className="num" style={{ textAlign: "right" }}>
                  {fmtNum(r.avg_sharpe)}
                </span>
                <span
                  className={`num ${r.avg_return > 0 ? "pos" : r.avg_return < 0 ? "neg" : ""}`}
                  style={{ textAlign: "right" }}
                >
                  {fmtPct(r.avg_return)}
                </span>
                <span className="num neg" style={{ textAlign: "right" }}>
                  {fmtPct(r.avg_mdd)}
                </span>
                <span className="num" style={{ textAlign: "right" }}>
                  {fmtPct(r.avg_win_rate, 1)}
                </span>
                <span
                  className={`num ${r.avg_alpha > 0 ? "pos" : r.avg_alpha < 0 ? "neg" : ""}`}
                  style={{ textAlign: "right" }}
                >
                  {fmtPct(r.avg_alpha)}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <CustomBuilder rankings={gridRankings} />

      {tableData?.preset && (
        <section className="card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">DEF</span>
              {tableData.preset.name}
            </div>
            <div className="card-meta">{tableData.preset.key}</div>
          </div>
          <div className="strategy-def">
            <div className="def-section">
              <div className="def-label">파라미터</div>
              <div className="def-params">
                {tableData.preset.parameters.map((p) => (
                  <span key={p.name} className="def-param">
                    <span className="def-param-label">
                      {p.label_ko ?? p.name}
                    </span>
                    <span className="def-param-value num">
                      {String(p.default)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
            <div className="def-section muted">
              사전 계산 시 위 default 값으로 1Y 시뮬레이션. 시연 단계에서 사용자
              파라미터 편집은 미지원 (후속 단계에서 라이브 백테스트 시 활성).
            </div>
          </div>
        </section>
      )}

      {tableData && presetKey && (
        <section className="card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">TKR</span>
              {tableData.preset?.name ?? presetKey} — 종목별 결과
            </div>
            <div className="card-meta">
              {okRows.length}종목 × 1Y · 샤프 내림차순 · 클릭 시 차트
            </div>
          </div>
          <div className="strategy-ticker-table">
            <div className="strategy-ticker-row head dim">
              <span>종목</span>
              <span>섹터</span>
              <span style={{ textAlign: "right" }}>샤프</span>
              <span style={{ textAlign: "right" }}>수익률</span>
              <span style={{ textAlign: "right" }}>MDD</span>
              <span style={{ textAlign: "right" }}>거래</span>
              <span style={{ textAlign: "right" }}>승률</span>
              <span style={{ textAlign: "right" }}>α</span>
            </div>
            {okRows.slice(0, 25).map((r) => {
              const meta = findByCode(r.code);
              const m = isOk(r.metrics) ? r.metrics : null;
              if (!m) return null;
              const active = r.code === code;
              return (
                <Link
                  key={r.code}
                  href={`/strategies?preset=${presetKey}&code=${r.code}`}
                  className={`strategy-ticker-row strategy-ticker-link${active ? " is-active" : ""}`}
                >
                  <span className="t-name">
                    {meta?.name ?? r.code}{" "}
                    <span className="ticker num">{r.code}</span>
                  </span>
                  <span className="dim">{meta?.sector ?? "—"}</span>
                  <span className="num" style={{ textAlign: "right" }}>
                    {fmtNum(m.metrics.sharpe_ratio)}
                  </span>
                  <span
                    className={`num ${m.metrics.total_return > 0 ? "pos" : m.metrics.total_return < 0 ? "neg" : ""}`}
                    style={{ textAlign: "right" }}
                  >
                    {fmtPct(m.metrics.total_return)}
                  </span>
                  <span className="num neg" style={{ textAlign: "right" }}>
                    {fmtPct(m.metrics.max_drawdown)}
                  </span>
                  <span className="num" style={{ textAlign: "right" }}>
                    {m.metrics.total_trades}
                  </span>
                  <span className="num" style={{ textAlign: "right" }}>
                    {fmtPct(m.metrics.win_rate, 1)}
                  </span>
                  <span
                    className={`num ${m.alpha > 0 ? "pos" : m.alpha < 0 ? "neg" : ""}`}
                    style={{ textAlign: "right" }}
                  >
                    {fmtPct(m.alpha)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {detail && isOk(detail) && presetKey && code && risk && (
        <DetailCard
          presetName={tableData?.preset?.name ?? presetKey}
          code={code}
          risk={risk}
          detail={{
            equity_curve: detail.equity_curve,
            baseline_curve: detail.baseline_curve,
            metrics: detail.metrics,
            initial_capital: detail.initial_capital,
            final_capital: detail.final_capital,
            baseline_return: detail.baseline_return,
            strategy_return: detail.strategy_return,
            alpha: detail.alpha,
            trades: detail.trades,
          }}
        />
      )}
      </div>

      <aside className="strategies-chat-area">
        {presetKey && tableData?.preset && (
          <StrategyChatPanel
            presetKey={presetKey}
            presetName={tableData.preset.name}
            code={code}
            codeName={codeMeta?.name}
            presetKeys={presetKeys}
            codes={universeCodes}
          />
        )}
      </aside>
    </main>
  );
}

function DetailCard({
  presetName,
  code,
  detail,
  risk,
}: {
  presetName: string;
  code: string;
  risk: RiskMetrics;
  detail: {
    equity_curve: EquityPoint[];
    baseline_curve: EquityPoint[];
    metrics: {
      total_return: number;
      cagr: number;
      max_drawdown: number;
      sharpe_ratio: number;
      sortino_ratio: number;
      win_rate: number;
      profit_loss_ratio: number;
      total_trades: number;
      winning_trades: number;
      losing_trades: number;
    };
    initial_capital: number;
    final_capital: number;
    baseline_return: number;
    strategy_return: number;
    alpha: number;
    trades: Trade[];
  };
}) {
  const m = detail.metrics;
  const meta = findByCode(code);
  return (
    <>
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">CHT</span>
            {meta?.name ?? code} ({code}) · {presetName}
          </div>
          <div className="card-meta">
            전략 자본(브랜드) vs 기준선(중성, 단순 보유) — 1Y · α{" "}
            <span className={detail.alpha > 0 ? "pos" : "neg"}>
              {fmtPct(detail.alpha)}
            </span>
          </div>
        </div>
        <StrategyCharts
          stockCode={code}
          equity={detail.equity_curve}
          baseline={detail.baseline_curve}
          trades={detail.trades}
        />
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">MET</span>주요 메트릭
          </div>
          <div className="card-meta">
            샤프 {fmtNum(m.sharpe_ratio)} · r_f=0% 가정 · 산출 Python/NumPy
          </div>
        </div>
        <div className="metric-grid">
          <Metric
            label="총 수익률"
            value={fmtPct(m.total_return)}
            tone={m.total_return > 0 ? "pos" : "neg"}
          />
          <Metric label="CAGR" value={fmtPct(m.cagr)} tone={m.cagr > 0 ? "pos" : "neg"} />
          <Metric label="샤프" value={fmtNum(m.sharpe_ratio)} />
          <Metric label="소르티노" value={fmtNum(m.sortino_ratio)} />
          <Metric label="MDD" value={fmtPct(m.max_drawdown)} tone="neg" />
          <Metric label="승률" value={fmtPct(m.win_rate, 1)} />
          <Metric label="손익비" value={fmtNum(m.profit_loss_ratio)} />
          <Metric label="거래 횟수" value={String(m.total_trades)} />
          <Metric
            label="승/패"
            value={`${m.winning_trades} / ${m.losing_trades}`}
          />
          <Metric
            label="α (vs B&H)"
            value={fmtPct(detail.alpha)}
            tone={detail.alpha > 0 ? "pos" : "neg"}
          />
          <Metric label="초기 자본" value={`${fmtKrw(detail.initial_capital)} KRW`} />
          <Metric label="최종 자본" value={`${fmtKrw(detail.final_capital)} KRW`} />
          <Metric
            label={`VaR 95% (1일)`}
            value={risk.var95 != null ? fmtPct(risk.var95) : "—"}
            tone="neg"
          />
          <Metric
            label={`Beta (vs ${risk.benchmark ?? "—"})`}
            value={risk.beta != null ? fmtNum(risk.beta) : "—"}
          />
          <Metric
            label={`시장보정 α (vs ${risk.benchmark ?? "—"})`}
            value={risk.alphaJensen != null ? fmtPct(risk.alphaJensen) : "—"}
            tone={risk.alphaJensen != null && risk.alphaJensen >= 0 ? "pos" : "neg"}
          />
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">TRD</span>거래 기록
          </div>
          <div className="card-meta">
            {detail.trades.length}건 · 시뮬레이션 BUY/SELL 시점 (수수료·세금 반영)
          </div>
        </div>
        <div className="trade-table">
          <div className="trade-row head dim">
            <span>일자</span>
            <span>방향</span>
            <span style={{ textAlign: "right" }}>수량</span>
            <span style={{ textAlign: "right" }}>체결가</span>
            <span style={{ textAlign: "right" }}>수수료</span>
            <span style={{ textAlign: "right" }}>세금</span>
          </div>
          {detail.trades.length === 0 ? (
            <div className="trade-empty muted">거래 발생 없음</div>
          ) : (
            detail.trades.map((t, i) => (
              <div className="trade-row" key={`${t.date}-${i}`}>
                <span className="num">{t.date}</span>
                <span className={`trade-side trade-${t.side.toLowerCase()}`}>
                  {t.side === "BUY" ? "매수" : "매도"}
                </span>
                <span className="num" style={{ textAlign: "right" }}>
                  {t.quantity}
                </span>
                <span className="num" style={{ textAlign: "right" }}>
                  {fmtKrw(t.price)}
                </span>
                <span className="num dim" style={{ textAlign: "right" }}>
                  {fmtKrw(t.commission)}
                </span>
                <span className="num dim" style={{ textAlign: "right" }}>
                  {fmtKrw(t.tax)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "pos" | "neg";
}) {
  return (
    <div className="metric-cell">
      <div className="metric-label dim">{label}</div>
      <div className={`metric-value num${tone ? ` ${tone}` : ""}`}>{value}</div>
    </div>
  );
}
