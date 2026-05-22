"use client";

/**
 * 종목 페이지 분석 카드 — sourceId(A4/A5/A6/A7/A8/W3)별 실 데이터 시각화.
 *
 * 모든 type: /api/stock/[code]/analysis?type=<sourceId> fetch.
 * - A4 섹터 비교: 메트릭 표 (현재 vs 섹터 평균)
 * - A5 종목 순위: 메트릭별 universe 순위 표
 * - A6 상관관계: 같은 섹터 부분 매트릭스 SVG
 * - A7 변동성·모멘텀: 50종목 산포도 SVG (현재 강조)
 * - A8 백테스트: preset별 결과 표
 * - W3 워치리스트: client localStorage 기반 비교 (50종 안에 한해)
 */

import { useEffect, useState } from "react";

type Metrics = {
  return1Y: number | null;
  vol: number | null;
  sharpe: number | null;
  mdd: number | null;
  mom60: number | null;
};

const METRIC_LABEL: Record<keyof Metrics, string> = {
  return1Y: "1Y 수익률",
  vol: "변동성(연)",
  sharpe: "샤프",
  mdd: "MDD",
  mom60: "60D 모멘텀",
};

function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(1)}%`;
}
function fmtNum(v: number | null | undefined, d = 2): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toFixed(d);
}

type Props = {
  stockCode: string;
  sourceId: string;
  reason?: string;
  onRemove: () => void;
};

export function AnalysisCard({ stockCode, sourceId, reason, onRemove }: Props) {
  const [data, setData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let aborted = false;
    setLoading(true);
    setError(null);
    setData(null);
    fetch(`/api/stock/${stockCode}/analysis?type=${sourceId}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) {
          const j = (await r.json()) as { error?: string; message?: string };
          if (j.error === "unknown_code") throw new Error("이 종목은 DB에서 찾을 수 없습니다");
          if (j.error === "kr_only") throw new Error(j.message || "이 카드는 한국 50종에만 적용됩니다");
          if (j.error === "sector_insufficient") throw new Error("같은 섹터에 비교 가능한 종목이 2개 이상 필요합니다");
          if (j.error === "no_ohlcv") throw new Error("OHLCV 데이터가 부족합니다 (60일 미만)");
          throw new Error(j.message || "데이터 없음");
        }
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (!aborted) setData(d);
      })
      .catch((e: unknown) => {
        if (!aborted) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!aborted) setLoading(false);
      });
    return () => {
      aborted = true;
    };
  }, [stockCode, sourceId]);

  return (
    <div className="slot-card">
      <div className="slot-card-head">
        <span className="slot-card-name">{titleFor(sourceId)}</span>
        <button
          type="button"
          className="slot-card-remove"
          onClick={onRemove}
          title="카드 제거"
        >
          ×
        </button>
      </div>
      <div className="slot-card-desc muted">{descFor(sourceId)}</div>
      {reason && (
        <div className="slot-card-reason">
          <span className="dim">AI 추천 이유</span> <span>{reason}</span>
        </div>
      )}
      <div className="slot-card-body">
        {loading && <div className="muted small">분석 데이터 로드 중…</div>}
        {error && <div className="bt-error small">⚠ {error}</div>}
        {data != null && !loading && !error && renderBody(sourceId, data)}
      </div>
    </div>
  );
}

function titleFor(id: string) {
  return (
    {
      A4: "섹터 비교",
      A5: "종목 순위",
      A6: "관련 종목 상관",
      A7: "변동성·모멘텀",
      A8: "전략 백테스트",
      W3: "워치리스트 비교",
    }[id] ?? id
  );
}
function descFor(id: string) {
  return (
    {
      A4: "같은 섹터 종목 평균과 비교한 결과 (1Y)",
      A5: "선정 50종 중 메트릭별 순위",
      A6: "같은 섹터 종목 간 1Y 수익률 상관계수",
      A7: "50종 변동성-60D 모멘텀 산포도, 현재 종목 강조",
      A8: "이 종목에 적용한 사전 백테스트 결과 (preset별)",
      W3: "내 워치리스트 종목과 메트릭 비교",
    }[id] ?? ""
  );
}

function renderBody(sourceId: string, data: unknown): React.ReactNode {
  if (sourceId === "A4") return <A4Body data={data as A4Data} />;
  if (sourceId === "A5") return <A5Body data={data as A5Data} />;
  if (sourceId === "A6") return <A6Body data={data as A6Data} />;
  if (sourceId === "A7") return <A7Body data={data as A7Data} />;
  if (sourceId === "A8") return <A8Body data={data as A8Data} />;
  if (sourceId === "W3") return <W3Body />;
  return null;
}

// ── A4 섹터 비교 ────────────────────────────────────
type A4Data = {
  sector: string;
  peerCount: number;
  me: Metrics;
  peerAvg: Metrics;
};
function A4Body({ data }: { data: A4Data }) {
  const fields: (keyof Metrics)[] = ["return1Y", "vol", "sharpe", "mdd", "mom60"];
  return (
    <table className="analysis-table">
      <thead>
        <tr>
          <th>지표</th>
          <th className="num">현재</th>
          <th className="num">섹터 평균</th>
          <th className="num">차이</th>
        </tr>
      </thead>
      <tbody>
        {fields.map((f) => {
          const me = data.me[f];
          const peer = data.peerAvg[f];
          const diff = me != null && peer != null ? me - peer : null;
          const isPct = f !== "sharpe";
          return (
            <tr key={f}>
              <td>{METRIC_LABEL[f]}</td>
              <td className="num">{isPct ? fmtPct(me) : fmtNum(me)}</td>
              <td className="num dim">{isPct ? fmtPct(peer) : fmtNum(peer)}</td>
              <td className={`num ${diff != null && diff > 0 ? "pos" : diff != null && diff < 0 ? "neg" : ""}`}>
                {diff == null ? "—" : `${diff > 0 ? "+" : ""}${isPct ? fmtPct(diff) : fmtNum(diff)}`}
              </td>
            </tr>
          );
        })}
      </tbody>
      <caption className="dim small">{data.sector} 섹터 동종 {data.peerCount}종 평균과 비교</caption>
    </table>
  );
}

// ── A5 종목 순위 ────────────────────────────────────
type A5Data = {
  universeSize: number;
  me: Metrics;
  rank: Record<keyof Metrics, number | null>;
};
function A5Body({ data }: { data: A5Data }) {
  const fields: (keyof Metrics)[] = ["return1Y", "vol", "sharpe", "mdd", "mom60"];
  return (
    <table className="analysis-table">
      <thead>
        <tr>
          <th>지표</th>
          <th className="num">값</th>
          <th className="num">순위</th>
        </tr>
      </thead>
      <tbody>
        {fields.map((f) => {
          const me = data.me[f];
          const rk = data.rank[f];
          const isPct = f !== "sharpe";
          return (
            <tr key={f}>
              <td>{METRIC_LABEL[f]}</td>
              <td className="num">{isPct ? fmtPct(me) : fmtNum(me)}</td>
              <td className="num">{rk == null ? "—" : `${rk} / ${data.universeSize}`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ── A6 상관 (SectorCorrelationCard와 동일 SVG 구조) ──────
type CorrCell = number | null;
type A6Data = {
  sector: string;
  matrix: {
    codes: { code: string; name: string; sector: string; market: string }[];
    matrix: CorrCell[][];
    stats: { median: number; min: number; max: number; pairs: number };
  };
};
const C_NEG = [211, 58, 58];
const C_NEU = [240, 242, 247];
const C_POS = [30, 158, 94];
function corrColor(v: CorrCell, med: number): string {
  if (v == null) return "#f3f4f6";
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const rgb = (r: number[]) => `rgb(${Math.round(r[0])},${Math.round(r[1])},${Math.round(r[2])})`;
  if (v < 0) {
    const t = Math.min(1, Math.abs(v));
    return rgb([lerp(C_NEU[0], C_NEG[0], t), lerp(C_NEU[1], C_NEG[1], t), lerp(C_NEU[2], C_NEG[2], t)]);
  }
  if (v < med) return rgb(C_NEU);
  const t = Math.min(1, Math.max(0, (v - med) / Math.max(1e-6, 1 - med)));
  return rgb([lerp(C_NEU[0], C_POS[0], t), lerp(C_NEU[1], C_POS[1], t), lerp(C_NEU[2], C_POS[2], t)]);
}
function pickCellSize(n: number): number {
  if (n <= 6) return 32;
  if (n <= 9) return 26;
  if (n <= 14) return 22;
  return 18;
}
function A6Body({ data }: { data: A6Data }) {
  const m = data.matrix;
  const N = m.codes.length;
  const CELL = pickCellSize(N);
  const LABEL_W = 88;
  const LABEL_H = 78;
  const PAD = 10;
  const W = LABEL_W + N * CELL + PAD;
  const H = LABEL_H + N * CELL + PAD;
  return (
    <div className="heatmap-scroll">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMinYMin meet" className="heatmap-svg heatmap-svg-fluid" role="img" aria-label={`${data.sector} 상관`}>
        {m.codes.map((c, j) => (
          <text key={`col-${c.code}`} x={LABEL_W + j * CELL + CELL / 2} y={LABEL_H - 6} fontSize={10} transform={`rotate(-45, ${LABEL_W + j * CELL + CELL / 2}, ${LABEL_H - 6})`} fill="#444a57" textAnchor="start">
            {c.name.length > 8 ? c.name.slice(0, 7) + "…" : c.name}
          </text>
        ))}
        {m.codes.map((c, i) => (
          <text key={`row-${c.code}`} x={LABEL_W - 6} y={LABEL_H + i * CELL + CELL / 2 + 3} fontSize={10} fill="#444a57" textAnchor="end">
            {c.name.length > 10 ? c.name.slice(0, 9) + "…" : c.name}
          </text>
        ))}
        {m.matrix.map((row, i) =>
          row.map((v, j) => (
            <rect key={`c-${i}-${j}`} x={LABEL_W + j * CELL} y={LABEL_H + i * CELL} width={CELL - 1.5} height={CELL - 1.5} fill={corrColor(v, m.stats.median)}>
              <title>{m.codes[i].name} × {m.codes[j].name}: {v == null ? "—" : v.toFixed(3)}</title>
            </rect>
          )),
        )}
        {CELL >= 26 &&
          m.matrix.map((row, i) =>
            row.map((v, j) => {
              if (v == null) return null;
              const cx = LABEL_W + j * CELL + (CELL - 1.5) / 2;
              const cy = LABEL_H + i * CELL + (CELL - 1.5) / 2 + 3;
              const isStrong = Math.abs(v) > 0.5;
              return (
                <text key={`t-${i}-${j}`} x={cx} y={cy} fontSize={8} textAnchor="middle" fill={isStrong ? "#fff" : "#1a1d24"} style={{ pointerEvents: "none", fontVariantNumeric: "tabular-nums" }}>
                  {v.toFixed(2)}
                </text>
              );
            }),
          )}
      </svg>
    </div>
  );
}

// ── A7 변동성-모멘텀 산포도 ────────────────────────────
type A7Data = {
  currentCode: string;
  points: { code: string; name: string; sector: string; vol: number; mom60: number }[];
};
function A7Body({ data }: { data: A7Data }) {
  const W = 360;
  const H = 220;
  const PAD = 28;
  const xs = data.points.map((p) => p.vol);
  const ys = data.points.map((p) => p.mom60);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  function sx(v: number) {
    return PAD + ((v - xMin) / (xMax - xMin || 1)) * (W - PAD * 2);
  }
  function sy(v: number) {
    return H - PAD - ((v - yMin) / (yMax - yMin || 1)) * (H - PAD * 2);
  }
  return (
    <div className="heatmap-scroll">
      <svg width={W} height={H} role="img" aria-label="변동성-모멘텀 산포도">
        {/* 축 */}
        <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="#cdd2dc" strokeWidth={1} />
        <line x1={PAD} y1={PAD} x2={PAD} y2={H - PAD} stroke="#cdd2dc" strokeWidth={1} />
        <text x={W - PAD} y={H - 8} textAnchor="end" fontSize={10} fill="#6e727b">변동성(연) →</text>
        <text x={4} y={PAD + 4} fontSize={10} fill="#6e727b">↑ 60D 모멘텀</text>
        {/* 점 */}
        {data.points.map((p) => {
          const isMe = p.code === data.currentCode;
          return (
            <g key={p.code}>
              <circle
                cx={sx(p.vol)}
                cy={sy(p.mom60)}
                r={isMe ? 6 : 3}
                fill={isMe ? "#4F58B8" : "#9aa0ab"}
                opacity={isMe ? 1 : 0.55}
                stroke={isMe ? "#fff" : "none"}
                strokeWidth={isMe ? 2 : 0}
              >
                <title>{p.name} · 변동성 {fmtPct(p.vol)} · 모멘텀 {fmtPct(p.mom60)}</title>
              </circle>
              {isMe && (
                <text x={sx(p.vol) + 8} y={sy(p.mom60) - 6} fontSize={10} fill="#4F58B8" fontWeight={600}>
                  {p.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── A8 백테스트 ────────────────────────────────────
type A8Row = {
  preset: string;
  label: string;
  metrics: {
    cagr?: number;
    sharpe_ratio?: number;
    max_drawdown?: number;
    win_rate?: number;
    total_return?: number;
  };
};
type A8Data = {
  name: string;
  period: string;
  rows: A8Row[];
};
function A8Body({ data }: { data: A8Data }) {
  if (data.rows.length === 0) {
    return <div className="muted small">이 종목의 사전 백테스트 결과가 없습니다.</div>;
  }
  return (
    <table className="analysis-table">
      <thead>
        <tr>
          <th>전략</th>
          <th className="num">수익률</th>
          <th className="num">샤프</th>
          <th className="num">MDD</th>
          <th className="num">승률</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.slice(0, 6).map((r) => (
          <tr key={r.preset}>
            <td>{r.label}</td>
            <td className="num">{fmtPct(r.metrics.total_return)}</td>
            <td className="num">{fmtNum(r.metrics.sharpe_ratio)}</td>
            <td className="num neg">{fmtPct(r.metrics.max_drawdown)}</td>
            <td className="num">{fmtPct(r.metrics.win_rate)}</td>
          </tr>
        ))}
      </tbody>
      <caption className="dim small">{data.period} · 사전 계산 결과</caption>
    </table>
  );
}

// ── W3 워치리스트 비교 (client localStorage) ────────
function W3Body() {
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("watchlist");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCodes(parsed.filter((x): x is string => typeof x === "string"));
      }
    } catch {
      // ignore
    }
  }, []);
  if (codes.length === 0) {
    return (
      <div className="muted small">
        워치리스트가 비어있습니다. <a className="link-underline" href="/watchlist">/watchlist</a>에서 종목을 추가하세요.
      </div>
    );
  }
  return (
    <div className="muted small">
      현재 워치리스트: <strong>{codes.length}종</strong>. 비교 데이터 연동은 이후 사이클에서 확장 예정.
    </div>
  );
}
