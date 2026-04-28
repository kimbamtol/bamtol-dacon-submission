/**
 * 답변 위젯 카탈로그 — A1~A8 (A9는 answer-dashboard의 헤드라인이 별도 처리).
 *
 * 각 위젯은 widget_plan.uses[]가 가리키는 도구 결과(call_id)를 받아 렌더한다.
 * 도구 결과 형식이 위젯 기대와 다르면 "데이터 형식 불일치" placeholder.
 *
 * 차트는 자체 SVG (VISUALIZATION.md §5의 lightweight-charts·recharts는 의존성 없이
 * 시연 가능한 범위에서 SVG로 충분히 표현). 모든 색은 DESIGN.md §1 토큰.
 */

import type { OhlcvBar } from "@/lib/data/synthetic";
import type { WidgetId } from "@/lib/routing/types";
import { findByCode } from "@/lib/routing/universe";
import { LineChart, type LineChartSeries } from "@/app/components/charts/line-chart";
import { ExpandableChart } from "@/app/components/charts/expandable-chart";

type ToolResults = Record<string, unknown>;

export function WidgetRenderer({
  widget_id,
  uses,
  tool_results,
  slots_tickers,
}: {
  widget_id: WidgetId;
  uses: readonly string[];
  tool_results: ToolResults;
  slots_tickers: readonly string[];
}) {
  const primary = uses[0] ? tool_results[uses[0]] : undefined;
  const secondary = uses[1] ? tool_results[uses[1]] : undefined;

  switch (widget_id) {
    case "A1":
      return <A1TimeSeries data={primary} />;
    case "A2":
      return <A2TechIndicators data={primary} />;
    case "A3":
      return <A3RiskCards data={primary} />;
    case "A4":
      return <A4Compare data={primary} secondary={secondary} />;
    case "A5":
      return <A5Ranking data={primary} />;
    case "A6":
      return <A6Correlation data={primary} />;
    case "A7":
      return <A7Scatter data={primary} highlight={slots_tickers} />;
    case "A8":
      return <A8Backtest data={primary} />;
    case "W1":
      return <W1MarketIndexChart data={primary} />;
    case "W2":
      return <W2SectorHeatmapAnswer data={primary} />;
    case "W5":
      return <W5StrategyRadarAnswer data={primary} />;
    default:
      return null; // A9는 별도, 그 외 W0/W3/W4/W6은 답변 단계에서 매핑되는 도구가 없음
  }
}

// ── 공용 유틸 ─────────────────────────────────────────
function isObject(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === "object";
}

function pct(v: number, digits = 2): string {
  return `${(v * 100).toFixed(digits)}%`;
}

function tickerName(code: string): string {
  return findByCode(code)?.name ?? code;
}

function PlaceholderCard({
  widget_id,
  reason,
}: {
  widget_id: WidgetId;
  reason: string;
}) {
  return (
    <article className="card answer-widget">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">{widget_id}</span>
          <span className="muted">데이터 대기</span>
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12 }}>
        {reason}
      </div>
    </article>
  );
}

function CardShell({
  widget_id,
  title,
  meta,
  children,
}: {
  widget_id: WidgetId;
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <article className="card answer-widget">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">{widget_id}</span>
          {title}
        </div>
        {meta ? <div className="card-meta">{meta}</div> : null}
      </div>
      {children}
    </article>
  );
}

// ── A1 시계열 차트 ────────────────────────────────────
type OhlcvItem = { ticker: string; bars: OhlcvBar[] };
function isGetOhlcvSingle(d: unknown): d is { items: OhlcvItem[]; period: string } {
  return (
    isObject(d) &&
    Array.isArray(d.items) &&
    d.items.length > 0 &&
    isObject(d.items[0]) &&
    Array.isArray((d.items[0] as { bars?: unknown }).bars)
  );
}

function A1TimeSeries({ data }: { data: unknown }) {
  if (!isGetOhlcvSingle(data)) {
    return <PlaceholderCard widget_id="A1" reason="OHLCV 데이터 없음" />;
  }
  const item = data.items[0];
  const last = item.bars[item.bars.length - 1]?.close ?? 0;
  const first = item.bars[0]?.close ?? 0;
  const ret = first === 0 ? 0 : last / first - 1;
  const meta = `${data.period} · ${pct(ret, 1)}`;
  const series: LineChartSeries[] = [
    {
      id: item.ticker,
      label: tickerName(item.ticker),
      color: last >= first ? "#1E9E5E" : "#D33A3A",
      data: item.bars.map((b) => ({ time: b.date, value: b.close })),
      width: 1.6,
    },
  ];
  return (
    <CardShell
      widget_id="A1"
      title={`${tickerName(item.ticker)} 시계열`}
      meta={meta}
    >
      <ExpandableChart title={`A1 · ${tickerName(item.ticker)} 시계열`} meta={meta}>
        <LineChart series={series} format="price" minHeight={260} />
      </ExpandableChart>
    </CardShell>
  );
}


// ── A2 기술적 지표 ────────────────────────────────────
type CalcRow = {
  ticker: string;
  values: Record<string, unknown>;
  error?: string;
};
function isCalcResult(d: unknown): d is { items: CalcRow[]; metrics: string[] } {
  return (
    isObject(d) &&
    Array.isArray(d.items) &&
    Array.isArray(d.metrics)
  );
}

function getValueNum(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (isObject(v) && typeof v.value === "number") return v.value;
  return null;
}

function A2TechIndicators({ data }: { data: unknown }) {
  if (!isCalcResult(data)) {
    return <PlaceholderCard widget_id="A2" reason="지표 계산 결과 없음" />;
  }
  const item = data.items[0];
  const techMetrics = ["RSI", "MACD", "STOCH", "MA20", "MA60", "BBAND"];
  const present = techMetrics.filter((m) => m in item.values);
  if (present.length === 0) {
    return <PlaceholderCard widget_id="A2" reason="기술적 지표 없음" />;
  }
  return (
    <CardShell widget_id="A2" title={`${tickerName(item.ticker)} 기술적 지표`}>
      <div className="metric-grid">
        {present.map((m) => {
          const v = item.values[m];
          return <MetricCell key={m} label={m} value={renderMetricValue(m, v)} />;
        })}
      </div>
    </CardShell>
  );
}

function renderMetricValue(metric: string, v: unknown): {
  primary: string;
  tone: "pos" | "neg" | "neu";
  detail?: string;
} {
  if (isObject(v) && typeof v.error === "string") {
    return { primary: "—", tone: "neu", detail: "error" };
  }
  if (metric === "RSI") {
    const n = getValueNum(v);
    if (n == null) return { primary: "—", tone: "neu" };
    const tone = n > 70 ? "neg" : n < 30 ? "pos" : "neu";
    const detail = n > 70 ? "과매수" : n < 30 ? "과매도" : "중립";
    return { primary: n.toFixed(1), tone, detail };
  }
  if (metric === "MACD" && isObject(v)) {
    const macd = typeof v.macd === "number" ? v.macd : null;
    const signal = typeof v.signal === "number" ? v.signal : null;
    if (macd == null || signal == null) return { primary: "—", tone: "neu" };
    const cross = macd >= signal ? "골든" : "데드";
    return {
      primary: macd.toFixed(2),
      tone: macd >= signal ? "pos" : "neg",
      detail: `${cross} (sig ${signal.toFixed(2)})`,
    };
  }
  if (metric === "STOCH" && isObject(v)) {
    const k = typeof v.k === "number" ? v.k : null;
    const d = typeof v.d === "number" ? v.d : null;
    if (k == null || d == null) return { primary: "—", tone: "neu" };
    return {
      primary: `${k.toFixed(0)} / ${d.toFixed(0)}`,
      tone: k >= d ? "pos" : "neg",
      detail: "%K / %D",
    };
  }
  if (metric === "MA20" || metric === "MA60") {
    const n = getValueNum(v);
    return n == null
      ? { primary: "—", tone: "neu" }
      : { primary: n.toLocaleString(undefined, { maximumFractionDigits: 0 }), tone: "neu" };
  }
  if (metric === "BBAND" && isObject(v)) {
    const u = typeof v.upper === "number" ? v.upper : null;
    const l = typeof v.lower === "number" ? v.lower : null;
    if (u == null || l == null) return { primary: "—", tone: "neu" };
    return {
      primary: `${l.toFixed(0)} ~ ${u.toFixed(0)}`,
      tone: "neu",
      detail: "lower~upper",
    };
  }
  // SHARPE/MDD/VOL/RETURN/CAGR/MOMENTUM_60D/WIN_RATE
  const n = getValueNum(v);
  if (n == null) return { primary: "—", tone: "neu" };
  if (metric === "MDD")
    return { primary: pct(n, 1), tone: n < -0.15 ? "neg" : "neu" };
  if (metric === "VOL")
    return { primary: pct(n / 100, 1), tone: "neu", detail: "annualized" };
  if (metric === "SHARPE")
    return { primary: n.toFixed(2), tone: n >= 1 ? "pos" : n < 0 ? "neg" : "neu" };
  if (metric === "RETURN" || metric === "CAGR" || metric === "MOMENTUM_60D")
    return { primary: pct(n, 1), tone: n >= 0 ? "pos" : "neg" };
  if (metric === "WIN_RATE")
    return { primary: pct(n, 0), tone: n >= 0.5 ? "pos" : "neg" };
  return { primary: String(n), tone: "neu" };
}

function MetricCell({
  label,
  value,
}: {
  label: string;
  value: { primary: string; tone: "pos" | "neg" | "neu"; detail?: string };
}) {
  return (
    <div className="metric-cell">
      <div className="metric-label">{label}</div>
      <div className={`metric-value num ${value.tone}`}>{value.primary}</div>
      {value.detail ? <div className="metric-detail">{value.detail}</div> : null}
    </div>
  );
}

// ── A3 리스크 지표 ────────────────────────────────────
function A3RiskCards({ data }: { data: unknown }) {
  if (!isCalcResult(data)) {
    return <PlaceholderCard widget_id="A3" reason="리스크 계산 결과 없음" />;
  }
  const riskMetrics = ["SHARPE", "MDD", "VOL", "RETURN", "CAGR"];
  // 다중 종목이면 각 종목의 SHARPE/MDD/VOL을 표로
  if (data.items.length > 1) {
    return (
      <CardShell
        widget_id="A3"
        title="리스크 지표 (다중 종목)"
        meta={`${data.items.length}종목`}
      >
        <div className="risk-table">
          <div className="risk-row risk-head muted">
            <span>종목</span>
            {riskMetrics
              .filter((m) => m in (data.items[0]?.values ?? {}))
              .map((m) => (
                <span key={m}>{m}</span>
              ))}
          </div>
          {data.items.map((it) => (
            <div className="risk-row" key={it.ticker}>
              <span className="risk-name">{tickerName(it.ticker)}</span>
              {riskMetrics
                .filter((m) => m in it.values)
                .map((m) => {
                  const v = renderMetricValue(m, it.values[m]);
                  return (
                    <span key={m} className={`num ${v.tone}`}>
                      {v.primary}
                    </span>
                  );
                })}
            </div>
          ))}
        </div>
      </CardShell>
    );
  }
  // 단일 종목 카드 그리드
  const item = data.items[0];
  const present = riskMetrics.filter((m) => m in item.values);
  if (present.length === 0) {
    return <PlaceholderCard widget_id="A3" reason="리스크 지표 없음" />;
  }
  return (
    <CardShell widget_id="A3" title={`${tickerName(item.ticker)} 리스크`}>
      <div className="metric-grid">
        {present.map((m) => (
          <MetricCell key={m} label={m} value={renderMetricValue(m, item.values[m])} />
        ))}
      </div>
    </CardShell>
  );
}

// ── A4 비교표 / 섹터 행렬 ──────────────────────────────
type SectorEntry = {
  sector_id: string;
  sector_name: string;
  return_pct: number;
  ticker_count: number;
};
function isSectorHeatmap(d: unknown): d is { sectors: SectorEntry[]; period: string } {
  return (
    isObject(d) &&
    Array.isArray(d.sectors) &&
    d.sectors.every(
      (s) =>
        isObject(s) &&
        typeof s.sector_name === "string" &&
        typeof s.return_pct === "number",
    )
  );
}

function A4Compare({
  data,
  secondary,
}: {
  data: unknown;
  secondary: unknown;
}) {
  // sector compare 우선 (data 또는 secondary 어느 쪽이 sectorHeatmap)
  const sh = [data, secondary].find(isSectorHeatmap);
  if (sh) {
    return (
      <CardShell
        widget_id="A4"
        title="섹터 비교"
        meta={`${sh.sectors.length} sectors · ${sh.period}`}
      >
        <div className="sector-grid">
          {sh.sectors.map((s) => (
            <div
              className="sector-cell"
              key={s.sector_id}
              data-tone={toneByReturn(s.return_pct)}
            >
              <div className="sector-cell-name">{s.sector_name}</div>
              <div className="sector-cell-ret num">{pct(s.return_pct, 1)}</div>
              <div className="sector-cell-count num dim">{s.ticker_count}종목</div>
            </div>
          ))}
        </div>
      </CardShell>
    );
  }
  // stock compare — calcIndicator 다중 종목 결과를 표로
  if (isCalcResult(data) && data.items.length >= 2) {
    return (
      <CardShell
        widget_id="A4"
        title="종목 비교"
        meta={`${data.items.length}종목`}
      >
        <div className="risk-table">
          <div className="risk-row risk-head muted">
            <span>종목</span>
            {data.metrics.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
          {data.items.map((it) => (
            <div className="risk-row" key={it.ticker}>
              <span className="risk-name">{tickerName(it.ticker)}</span>
              {data.metrics.map((m) => {
                const v = renderMetricValue(m, it.values[m]);
                return (
                  <span key={m} className={`num ${v.tone}`}>
                    {v.primary}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </CardShell>
    );
  }
  return <PlaceholderCard widget_id="A4" reason="비교 데이터 없음" />;
}

function toneByReturn(r: number): "sp" | "p" | "wp" | "wn" | "n" | "sn" {
  if (r >= 0.04) return "sp";
  if (r >= 0.02) return "p";
  if (r >= 0) return "wp";
  if (r >= -0.02) return "wn";
  if (r >= -0.04) return "n";
  return "sn";
}

// ── A5 순위표 ──────────────────────────────────────────
type OutlierGroup = {
  sector_name: string | null;
  outliers: Array<{ ticker: string; value: number; score: number }>;
};
type OutliersResult = { groups: OutlierGroup[]; metric?: string };
function isOutliers(d: unknown): d is OutliersResult {
  return (
    isObject(d) &&
    Array.isArray(d.groups) &&
    d.groups.every((g) => isObject(g) && Array.isArray(g.outliers))
  );
}
function isStrategyRanking(d: unknown): d is {
  metric: string;
  items: Array<{ id: string; name: string; sharpe: number; vol: number; mdd: number }>;
} {
  return (
    isObject(d) &&
    Array.isArray(d.items) &&
    d.items.every(
      (i) =>
        isObject(i) &&
        typeof i.name === "string" &&
        typeof i.sharpe === "number",
    )
  );
}
function isSectorAggregate(d: unknown): d is {
  metric: string;
  sectors: Array<{ sector_name: string; value: number; n_members: number }>;
} {
  return (
    isObject(d) &&
    Array.isArray(d.sectors) &&
    d.sectors.every(
      (s) =>
        isObject(s) &&
        typeof s.sector_name === "string" &&
        typeof s.value === "number",
    )
  );
}

function A5Ranking({ data }: { data: unknown }) {
  if (isOutliers(data)) {
    const all = data.groups.flatMap((g) =>
      g.outliers.map((o) => ({
        label: tickerName(o.ticker),
        sub: g.sector_name ?? "—",
        value: o.value,
        score: o.score,
      })),
    );
    if (all.length === 0) {
      return <PlaceholderCard widget_id="A5" reason="이상치 종목 없음" />;
    }
    all.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
    return (
      <CardShell
        widget_id="A5"
        title="이상치 순위"
        meta={`${data.metric ?? "—"} · ${all.length}건`}
      >
        <RankList
          items={all.slice(0, 10).map((x) => ({
            label: x.label,
            sub: x.sub,
            value: x.value,
            secondary: `z ${x.score.toFixed(2)}`,
          }))}
          format="pct"
        />
      </CardShell>
    );
  }
  if (isStrategyRanking(data)) {
    return (
      <CardShell
        widget_id="A5"
        title="전략 순위"
        meta={`${data.metric} · ${data.items.length}건`}
      >
        <RankList
          items={data.items.map((i) => ({
            label: i.name,
            sub: `mdd ${pct(i.mdd, 0)}`,
            value: i.sharpe,
            secondary: `vol ${pct(i.vol, 0)}`,
          }))}
          format="raw"
        />
      </CardShell>
    );
  }
  if (isSectorAggregate(data)) {
    const sorted = [...data.sectors].sort((a, b) => b.value - a.value);
    return (
      <CardShell
        widget_id="A5"
        title="섹터 순위"
        meta={`${data.metric} · ${sorted.length}섹터`}
      >
        <RankList
          items={sorted.map((s) => ({
            label: s.sector_name,
            sub: `${s.n_members}종목`,
            value: s.value,
            secondary: undefined,
          }))}
          format="pct"
        />
      </CardShell>
    );
  }
  return <PlaceholderCard widget_id="A5" reason="순위 데이터 없음" />;
}

function RankList({
  items,
  format,
}: {
  items: Array<{ label: string; sub: string; value: number; secondary?: string }>;
  format: "pct" | "raw";
}) {
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1e-6);
  return (
    <div className="rank-list">
      {items.map((it, i) => {
        const w = (Math.abs(it.value) / max) * 100;
        const tone = it.value >= 0 ? "pos" : "neg";
        const valStr = format === "pct" ? pct(it.value, 1) : it.value.toFixed(2);
        return (
          <div className="rank-row" key={`${it.label}-${i}`}>
            <span className="rank-i num dim">{(i + 1).toString().padStart(2, "0")}</span>
            <div className="rank-mid">
              <div className="rank-label">{it.label}</div>
              <div className="rank-sub dim">{it.sub}</div>
            </div>
            <div className="rank-bar-wrap">
              <div
                className={`rank-bar ${tone}`}
                style={{ width: `${w}%` }}
              ></div>
            </div>
            <span className={`num ${tone}`}>{valStr}</span>
            {it.secondary ? <span className="dim num">{it.secondary}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

// ── A6 상관관계 매트릭스 ───────────────────────────────
type CorrResult = {
  tickers: string[];
  matrix: number[][];
  warnings?: Array<{ ticker: string; reason: string }>;
};
function isCorr(d: unknown): d is CorrResult {
  return (
    isObject(d) &&
    Array.isArray(d.tickers) &&
    Array.isArray(d.matrix)
  );
}

function A6Correlation({ data }: { data: unknown }) {
  if (!isCorr(data)) {
    return <PlaceholderCard widget_id="A6" reason="상관계수 데이터 없음" />;
  }
  const n = data.tickers.length;
  const cellSize = Math.max(20, Math.min(48, 360 / Math.max(n, 1)));
  return (
    <CardShell widget_id="A6" title="상관관계" meta={`${n}×${n} · Pearson ρ · 일간 수익률 기준`}>
      <div className="corr-grid" style={{ gridTemplateColumns: `60px repeat(${n}, ${cellSize}px)` }}>
        {/* header row */}
        <div className="corr-cell corr-head"></div>
        {data.tickers.map((t) => (
          <div className="corr-cell corr-head dim" key={`h-${t}`}>
            {tickerName(t).slice(0, 4)}
          </div>
        ))}
        {data.matrix.map((row, i) => (
          <CorrRow
            key={i}
            label={tickerName(data.tickers[i])}
            row={row}
            cellSize={cellSize}
          />
        ))}
      </div>
      {/* I-7: 색상 → ρ 값 범례 */}
      <div className="corr-legend">
        <span className="dim num">상관계수 ρ</span>
        <span className="legend-swatch" style={{ background: "#D33A3A" }}></span>
        <span className="num">−1.0</span>
        <span className="legend-swatch" style={{ background: "#DC8585" }}></span>
        <span className="num">−0.7</span>
        <span className="legend-swatch" style={{ background: "#F4C5C5" }}></span>
        <span className="num">−0.4</span>
        <span className="legend-swatch" style={{ background: "#F0F1F4" }}></span>
        <span className="num">0</span>
        <span className="legend-swatch" style={{ background: "#C7E5D3" }}></span>
        <span className="num">+0.4</span>
        <span className="legend-swatch" style={{ background: "#76C499" }}></span>
        <span className="num">+0.7</span>
        <span className="legend-swatch" style={{ background: "#1E9E5E" }}></span>
        <span className="num">+1.0</span>
      </div>
    </CardShell>
  );
}

function CorrRow({
  label,
  row,
  cellSize,
}: {
  label: string;
  row: number[];
  cellSize: number;
}) {
  return (
    <>
      <div className="corr-cell corr-head dim">{label.slice(0, 4)}</div>
      {row.map((v, j) => {
        const bg = corrColor(v);
        const txt = Math.abs(v) > 0.5 ? "#fff" : "var(--text-primary)";
        return (
          <div
            key={j}
            className="corr-cell"
            style={{
              background: bg,
              color: txt,
              width: cellSize,
              height: cellSize,
            }}
          >
            {Number.isFinite(v) ? v.toFixed(2) : "—"}
          </div>
        );
      })}
    </>
  );
}

function corrColor(v: number): string {
  if (!Number.isFinite(v)) return "var(--bg-muted)";
  // -1 (red) → 0 (gray) → +1 (green). DESIGN 토큰 기반 단계.
  if (v >= 0.7) return "#1E9E5E";
  if (v >= 0.4) return "#76C499";
  if (v >= 0.1) return "#C7E5D3";
  if (v >= -0.1) return "#F0F1F4";
  if (v >= -0.4) return "#F4C5C5";
  if (v >= -0.7) return "#DC8585";
  return "#D33A3A";
}

// ── A7 변동성·모멘텀 산포도 ────────────────────────────
type UniverseOhlcv = {
  scope: "universe";
  items: Array<{ ticker: string; closes: number[] }>;
};
function isUniverseOhlcv(d: unknown): d is UniverseOhlcv {
  return (
    isObject(d) &&
    d.scope === "universe" &&
    Array.isArray(d.items) &&
    d.items.length > 0 &&
    isObject(d.items[0]) &&
    Array.isArray((d.items[0] as { closes?: unknown }).closes)
  );
}

function A7Scatter({
  data,
  highlight,
}: {
  data: unknown;
  highlight: readonly string[];
}) {
  if (!isUniverseOhlcv(data)) {
    return <PlaceholderCard widget_id="A7" reason="universe OHLCV 없음" />;
  }
  // 각 종목의 단순 변동성·모멘텀 산출
  const points = data.items
    .map((it) => {
      if (it.closes.length < 2) return null;
      const returns: number[] = [];
      for (let i = 1; i < it.closes.length; i++) {
        const prev = it.closes[i - 1];
        if (prev === 0) continue;
        returns.push(it.closes[i] / prev - 1);
      }
      const m = returns.reduce((s, x) => s + x, 0) / returns.length;
      const sd = Math.sqrt(
        returns.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(returns.length - 1, 1),
      );
      const mom = it.closes[it.closes.length - 1] / it.closes[0] - 1;
      return { ticker: it.ticker, vol: sd * Math.sqrt(252), mom };
    })
    .filter((p): p is { ticker: string; vol: number; mom: number } => p != null);

  const w = 540;
  const h = 220;
  const padL = 44;
  const padR = 18;
  const padT = 16;
  const padB = 36;
  const volMax = Math.max(...points.map((p) => p.vol), 0.1);
  const momAbsMax = Math.max(...points.map((p) => Math.abs(p.mom)), 0.05);
  const x = (v: number) => padL + (v / volMax) * (w - padL - padR);
  const y = (m: number) =>
    padT + (1 - (m + momAbsMax) / (2 * momAbsMax)) * (h - padT - padB);

  const highlightSet = new Set(highlight);
  return (
    <CardShell
      widget_id="A7"
      title="변동성 · 모멘텀"
      meta={`50종목 · annualized${highlight.length > 0 ? ` · ${tickerName(highlight[0])} 강조` : ""}`}
    >
      <svg className="w4-chart" viewBox={`0 0 ${w} ${h}`}>
        {/* axis */}
        <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="rgba(15,17,23,0.18)" strokeWidth="1" />
        <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="rgba(15,17,23,0.18)" strokeWidth="1" />
        {/* zero-momentum 가이드 */}
        <line
          x1={padL}
          y1={y(0)}
          x2={w - padR}
          y2={y(0)}
          stroke="rgba(15,17,23,0.08)"
          strokeWidth="1"
          strokeDasharray="2,3"
        />
        {/* x tick (variability annualized %) */}
        <g className="axis-tick" fill="rgba(15,17,23,0.55)">
          {[0, 0.25, 0.5, 0.75, 1.0].map((f) => (
            <text key={f} x={padL + f * (w - padL - padR)} y={h - padB + 14} textAnchor="middle">
              {(volMax * f * 100).toFixed(0)}%
            </text>
          ))}
          <text x={w - padR} y={h - 6} textAnchor="end" className="axis-name">
            변동성 (annualized σ) →
          </text>
        </g>
        {/* y tick (momentum %) */}
        <g className="axis-tick" fill="rgba(15,17,23,0.55)">
          {[1, 0.5, 0, -0.5, -1].map((f) => {
            const v = momAbsMax * f;
            return (
              <text key={f} x={padL - 6} y={y(v) + 3} textAnchor="end">
                {v >= 0 ? "+" : "−"}
                {Math.abs(v * 100).toFixed(0)}%
              </text>
            );
          })}
          <text x={padL} y={padT - 4} textAnchor="start" className="axis-name">
            ↑ 모멘텀 (구간 수익률)
          </text>
        </g>
        {points.map((p) => {
          const isHL = highlightSet.has(p.ticker);
          const fill = p.mom >= 0 ? "#1E9E5E" : "#D33A3A";
          return (
            <g key={p.ticker}>
              <circle
                cx={x(p.vol)}
                cy={y(p.mom)}
                r={isHL ? 6 : 3}
                fill={fill}
                fillOpacity={isHL ? 0.95 : 0.6}
                stroke="#FFFFFF"
                strokeWidth="0.6"
              />
              {isHL ? (
                <>
                  <circle
                    cx={x(p.vol)}
                    cy={y(p.mom)}
                    r={9}
                    fill="none"
                    stroke="#4F58B8"
                    strokeWidth="1.5"
                  />
                  <text
                    x={x(p.vol) + 12}
                    y={y(p.mom) + 4}
                    className="axis-label"
                    style={{ fill: "#4F58B8" }}
                  >
                    {tickerName(p.ticker)}
                  </text>
                </>
              ) : null}
            </g>
          );
        })}
      </svg>
    </CardShell>
  );
}

// ── A8 백테스트 결과 패널 (mock) ───────────────────────
type BacktestSample = {
  id: string;
  name?: string;
  sharpe: number;
  mdd: number;
  cagr: number;
  win_rate: number;
  turnover?: number;
  alpha?: number;
};
function isBacktest(d: unknown): d is {
  samples: BacktestSample[];
  status?: string;
  source?: string;
  generated_at?: string;
} {
  return (
    isObject(d) &&
    Array.isArray(d.samples) &&
    d.samples.every((s) => isObject(s) && typeof s.sharpe === "number")
  );
}

// ── W1 시장 지수 (답변용 재사용) ───────────────────────
type MarketIndexResult = {
  period: string;
  kospi: Array<{ date: string; close: number }>;
  kosdaq: Array<{ date: string; close: number }>;
  summary: { kospi_return: number; kosdaq_return: number };
};
function isMarketIndex(d: unknown): d is MarketIndexResult {
  return (
    isObject(d) &&
    Array.isArray(d.kospi) &&
    Array.isArray(d.kosdaq) &&
    isObject(d.summary)
  );
}

function W1MarketIndexChart({ data }: { data: unknown }) {
  if (!isMarketIndex(data)) {
    return <PlaceholderCard widget_id="W1" reason="지수 데이터 없음" />;
  }
  const norm = (rows: readonly { date: string; close: number }[]) => {
    if (rows.length === 0) return [] as { time: string; value: number }[];
    const base = rows[0].close;
    return rows.map((b) => ({
      time: b.date,
      value: base === 0 ? 0 : ((b.close - base) / base) * 100,
    }));
  };
  const series: LineChartSeries[] = [
    {
      id: "KOSPI",
      label: `KOSPI (${pct(data.summary.kospi_return, 1)})`,
      color: "#1E9E5E",
      data: norm(data.kospi),
      width: 1.6,
    },
    {
      id: "KOSDAQ",
      label: `KOSDAQ (${pct(data.summary.kosdaq_return, 1)})`,
      color: "#4F58B8",
      data: norm(data.kosdaq),
      width: 1.5,
    },
  ];
  return (
    <CardShell widget_id="W1" title="시장 지수" meta={data.period}>
      <ExpandableChart title="W1 · 시장 지수" meta={`${data.period} · 누적 등락률 (%)`}>
        <LineChart series={series} format="percent" minHeight={260} zeroLine />
      </ExpandableChart>
    </CardShell>
  );
}


// ── W2 섹터 히트맵 (답변용 재사용) — A4 sector 그리드와 동일 형식 ──────
function W2SectorHeatmapAnswer({ data }: { data: unknown }) {
  if (!isSectorHeatmap(data)) {
    return <PlaceholderCard widget_id="W2" reason="섹터 데이터 없음" />;
  }
  return (
    <CardShell
      widget_id="W2"
      title="섹터 히트맵"
      meta={`${data.sectors.length} sectors · ${data.period}`}
    >
      <div className="sector-grid">
        {data.sectors.map((s) => (
          <div
            className="sector-cell"
            key={s.sector_id}
            data-tone={toneByReturn(s.return_pct)}
          >
            <div className="sector-cell-name">{s.sector_name}</div>
            <div className="sector-cell-ret num">{pct(s.return_pct, 1)}</div>
            <div className="sector-cell-count num dim">{s.ticker_count}종목</div>
          </div>
        ))}
      </div>
    </CardShell>
  );
}

// ── W5 전략 5축 레이더 (답변용) ─────────────────────────
function W5StrategyRadarAnswer({ data }: { data: unknown }) {
  if (!isBacktest(data) || data.samples.length === 0) {
    return <PlaceholderCard widget_id="W5" reason="전략 결과 없음" />;
  }
  // 5축: 수익성(cagr), 위험관리(|mdd|, 작을수록 좋음), 위험조정(sharpe), 꾸준함(win_rate), 회전율(turnover, 작을수록 좋음)
  const axes: Array<{ key: keyof BacktestSample; label: string; invert: boolean; max: number }> = [
    { key: "cagr", label: "수익성", invert: false, max: 0.3 },
    { key: "mdd", label: "위험관리", invert: true, max: 0.3 },
    { key: "sharpe", label: "위험조정", invert: false, max: 2 },
    { key: "win_rate", label: "꾸준함", invert: false, max: 0.7 },
    { key: "turnover", label: "회전율", invert: true, max: 3 },
  ];
  const colors = ["#1E9E5E", "#4F58B8", "#B8761A"];
  const samples = data.samples.slice(0, 3);
  const cachedDate = data.generated_at ? data.generated_at.slice(0, 10) : null;
  const meta =
    data.status === "cached" && cachedDate
      ? `1Y · cached ${cachedDate}`
      : "1Y";
  return (
    <CardShell widget_id="W5" title="전략 5축 톱3" meta={meta}>
      <RadarChart axes={axes} samples={samples} colors={colors} />
      <div className="radar-legend">
        {samples.map((s, i) => (
          <div className="item" key={s.id}>
            <span className="swatch" style={{ background: colors[i] }}></span>
            <span className="name">{s.name ?? s.id}</span>
            <span className="meta">샤프 {s.sharpe.toFixed(2)}</span>
          </div>
        ))}
      </div>
      {data.status === "cached" && (
        <div className="muted radar-source">
          출처: StockNote engine 사전 계산 · 자세히 → /strategies
        </div>
      )}
    </CardShell>
  );
}

function RadarChart({
  axes,
  samples,
  colors,
}: {
  axes: Array<{ key: keyof BacktestSample; label: string; invert: boolean; max: number }>;
  samples: readonly BacktestSample[];
  colors: readonly string[];
}) {
  const w = 280;
  const h = 180;
  const cx = w / 2;
  const cy = h / 2 + 8;
  const radius = 72;
  const n = axes.length;
  const angleAt = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const norm = (axis: (typeof axes)[number], v: number | undefined): number => {
    if (v == null || !Number.isFinite(v)) return 0;
    const x = axis.invert ? Math.max(0, 1 - Math.abs(v) / axis.max) : Math.max(0, v / axis.max);
    return Math.min(1, x);
  };
  const point = (i: number, r: number) => {
    const a = angleAt(i);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  return (
    <svg className="w5-chart" viewBox={`0 0 ${w} ${h}`}>
      <g stroke="rgba(15,17,23,0.07)" strokeWidth="1" fill="none">
        {[0.25, 0.5, 0.75, 1.0].map((scale) => (
          <polygon
            key={scale}
            points={axes
              .map((_, i) => {
                const [x, y] = point(i, radius * scale);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ")}
          />
        ))}
      </g>
      <g stroke="rgba(15,17,23,0.12)" strokeWidth="1">
        {axes.map((_, i) => {
          const [x, y] = point(i, radius);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} />;
        })}
      </g>
      {samples.map((s, idx) => {
        const points = axes
          .map((ax, i) => {
            const v = (s as unknown as Record<string, number>)[ax.key as string] ?? 0;
            const r = norm(ax, v) * radius;
            const [x, y] = point(i, r);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ");
        return (
          <polygon
            key={s.id}
            points={points}
            fill={colors[idx]}
            fillOpacity="0.10"
            stroke={colors[idx]}
            strokeWidth="1.4"
          />
        );
      })}
      {axes.map((ax, i) => {
        const [x, y] = point(i, radius + 14);
        return (
          <text key={ax.label} x={x} y={y} textAnchor="middle" className="axis-label">
            {ax.label}
          </text>
        );
      })}
    </svg>
  );
}

function A8Backtest({ data }: { data: unknown }) {
  if (!isBacktest(data)) {
    return <PlaceholderCard widget_id="A8" reason="백테스트 결과 없음" />;
  }
  // I-7: 컬럼 헤더 + 샤프 가시화 막대 + 단위 명시.
  const sharpeMax = Math.max(...data.samples.map((s) => Math.abs(s.sharpe)), 1e-6);
  return (
    <CardShell
      widget_id="A8"
      title="백테스트 결과"
      meta={`${data.status === "mock" ? "mock · " : ""}${data.samples.length}전략 · 1Y · r_f=0% · 거래비용=0%`}
    >
      <div className="bt-list">
        <div className="bt-row bt-head muted">
          <div>전략</div>
          <span>샤프</span>
          <span>MDD</span>
          <span>CAGR</span>
          <span>승률</span>
        </div>
        {data.samples.map((s) => {
          const w = (Math.abs(s.sharpe) / sharpeMax) * 100;
          const tone = s.sharpe >= 0 ? "pos" : "neg";
          return (
            <div className="bt-row" key={s.id}>
              <div className="bt-name">
                {s.id}
                <div className="bt-bar-wrap">
                  <div className={`bt-bar ${tone}`} style={{ width: `${w}%` }}></div>
                </div>
              </div>
              <span className={`num ${tone}`}>{s.sharpe.toFixed(2)}</span>
              <span className="num neg">{pct(s.mdd, 0)}</span>
              <span className="num">{pct(s.cagr, 0)}</span>
              <span className="num dim">{pct(s.win_rate, 0)}</span>
            </div>
          );
        })}
      </div>
    </CardShell>
  );
}
