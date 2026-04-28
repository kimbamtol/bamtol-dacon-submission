"use client";

/**
 * 50종목 상관관계 히트맵 (SVG).
 *
 * 정책 (Codex Round 1):
 *  - diverging color, **중심값 = stats.median (편향 보정)** — 한국 주식은 대부분 양의 상관 분포
 *  - hover tooltip: 두 종목명 + 상관계수
 *  - 클릭: 행 종목 /stock/[code] 이동 (단순화)
 *  - 모바일: 가로 스크롤
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CorrelationMatrix, CorrelationCell } from "@/lib/market/correlation";

const CELL = 14;
const LABEL_W = 96;
const LABEL_H = 96;
const PAD = 12;

// 음의 상관: 빨강 / 양의 상관: 녹색. 중심값(median) 근처는 중성 회색.
const NEG = [211, 58, 58]; // #D33A3A
const NEU = [240, 242, 247];
const POS = [30, 158, 94]; // #1E9E5E

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function rgbStr(rgb: number[]): string {
  return `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
}

/**
 * corr 값 → 색. 3구간 분리 (Codex Round 1 권고):
 *   - v < 0       : NEU → NEG (|v| 0→1, 회색→빨강) — 음의 상관 강도
 *   - 0 ≤ v < med : NEU (회색, "약한 양의 상관 = 시장 평균 미만")
 *   - v ≥ med     : NEU → POS (med→1, 회색→녹색) — 시장 평균 이상 강한 양의 상관
 *
 * 이렇게 분리하면 "음의 상관(-0.08)은 항상 빨강" + "양의 상관 0.1은 회색"으로
 * 사용자가 부호와 강도를 직관적으로 구분 가능.
 */
function colorFor(v: CorrelationCell, median: number): string {
  if (v == null) return "#f3f4f6";
  if (v < 0) {
    const t = Math.min(1, Math.abs(v));
    return rgbStr([
      lerp(NEU[0], NEG[0], t),
      lerp(NEU[1], NEG[1], t),
      lerp(NEU[2], NEG[2], t),
    ]);
  }
  if (v < median) {
    // 약한 양의 상관 — 회색
    return rgbStr(NEU);
  }
  // v >= median — 회색→녹색
  const t = Math.min(1, Math.max(0, (v - median) / Math.max(1e-6, 1 - median)));
  return rgbStr([
    lerp(NEU[0], POS[0], t),
    lerp(NEU[1], POS[1], t),
    lerp(NEU[2], POS[2], t),
  ]);
}

type Props = {
  /** SSR fetch 결과 — 진입 즉시 렌더. */
  initial?: CorrelationMatrix | null;
};

export function CorrelationHeatmap({ initial = null }: Props) {
  const [data, setData] = useState<CorrelationMatrix | null>(initial);
  const [loading, setLoading] = useState(initial == null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<{
    i: number;
    j: number;
    x: number;
    y: number;
  } | null>(null);
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initial != null) return;
    let aborted = false;
    setLoading(true);
    setError(null);
    fetch("/api/market/correlation", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as CorrelationMatrix;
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
  }, [initial]);

  // 섹터별 그룹핑 라인 (셀 사이 구분선) 위치.
  const sectorBands = useMemo(() => {
    if (!data) return [];
    const out: { from: number; to: number; sector: string }[] = [];
    let s = 0;
    for (let i = 1; i <= data.codes.length; i++) {
      if (i === data.codes.length || data.codes[i].sector !== data.codes[s].sector) {
        out.push({ from: s, to: i, sector: data.codes[s].sector });
        s = i;
      }
    }
    return out;
  }, [data]);

  if (loading) {
    return <div className="muted heatmap-loading">상관관계 매트릭스 계산 중…</div>;
  }
  if (error || !data) {
    return (
      <div className="bt-error">
        ⚠ 상관관계 매트릭스 로드 실패{error ? `: ${error}` : ""}
      </div>
    );
  }

  const N = data.codes.length;
  const W = LABEL_W + N * CELL + PAD;
  const H = LABEL_H + N * CELL + PAD;

  function onCellMove(e: React.MouseEvent, i: number, j: number) {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHover({ i, j, x: e.clientX - rect.left, y: e.clientY - rect.top });
  }
  function onCellClick(i: number) {
    router.push(`/stock/${data!.codes[i].code}`);
  }

  return (
    <div className="heatmap-card-body">
      <div className="heatmap-meta dim">
        {N}종목 × 1Y 일수익률 Pearson 상관계수 · {data.startDate} ~ {data.endDate} ·
        중앙값 {data.stats.median.toFixed(2)} (색상 중심) · {data.stats.pairs} pairs ·
        섹터순 정렬
      </div>
      <div className="heatmap-legend">
        <span className="heatmap-legend-label dim">음(−1)</span>
        <span className="heatmap-legend-bar" />
        <span className="heatmap-legend-label dim">0</span>
        <span className="heatmap-legend-neutral" title="0 ≤ corr < 시장 평균(median) 구간 — 약한 양의 상관">
          시장 평균 미만
        </span>
        <span className="heatmap-legend-label dim">{data.stats.median.toFixed(2)}</span>
        <span className="heatmap-legend-bar2" />
        <span className="heatmap-legend-label dim">강한 양(+1)</span>
      </div>
      <div className="heatmap-scroll" ref={wrapRef}>
        <svg width={W} height={H} className="heatmap-svg" role="img" aria-label="50종목 상관관계 히트맵">
          {/* 컬럼 라벨 (위, 회전) */}
          {data.codes.map((c, j) => (
            <text
              key={`col-${c.code}`}
              x={LABEL_W + j * CELL + CELL / 2}
              y={LABEL_H - 4}
              fontSize={9}
              transform={`rotate(-60, ${LABEL_W + j * CELL + CELL / 2}, ${LABEL_H - 4})`}
              fill="#444a57"
              textAnchor="end"
            >
              {c.name.length > 8 ? c.name.slice(0, 7) + "…" : c.name}
            </text>
          ))}
          {/* 행 라벨 (왼쪽) */}
          {data.codes.map((c, i) => (
            <text
              key={`row-${c.code}`}
              x={LABEL_W - 6}
              y={LABEL_H + i * CELL + CELL / 2 + 3}
              fontSize={9}
              fill="#444a57"
              textAnchor="end"
            >
              {c.name.length > 10 ? c.name.slice(0, 9) + "…" : c.name}
            </text>
          ))}
          {/* 섹터 그룹 구분선 */}
          {sectorBands.slice(0, -1).map((b) => (
            <g key={`sect-${b.sector}-${b.to}`}>
              <line
                x1={LABEL_W}
                y1={LABEL_H + b.to * CELL}
                x2={LABEL_W + N * CELL}
                y2={LABEL_H + b.to * CELL}
                stroke="#1a1d24"
                strokeOpacity={0.15}
                strokeWidth={1}
              />
              <line
                x1={LABEL_W + b.to * CELL}
                y1={LABEL_H}
                x2={LABEL_W + b.to * CELL}
                y2={LABEL_H + N * CELL}
                stroke="#1a1d24"
                strokeOpacity={0.15}
                strokeWidth={1}
              />
            </g>
          ))}
          {/* 셀 */}
          {data.matrix.map((row, i) =>
            row.map((v, j) => (
              <rect
                key={`c-${i}-${j}`}
                x={LABEL_W + j * CELL}
                y={LABEL_H + i * CELL}
                width={CELL - 0.5}
                height={CELL - 0.5}
                fill={colorFor(v, data.stats.median)}
                stroke={hover && hover.i === i && hover.j === j ? "#1a1d24" : "transparent"}
                strokeWidth={1.5}
                style={{ cursor: "pointer" }}
                onMouseMove={(e) => onCellMove(e, i, j)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onCellClick(i)}
              >
                <title>
                  {data.codes[i].name} × {data.codes[j].name}:{" "}
                  {v == null ? "데이터 부족" : v.toFixed(3)}
                </title>
              </rect>
            )),
          )}
        </svg>
        {hover && (
          <div
            className="heatmap-tooltip"
            style={{ left: hover.x + 12, top: hover.y + 12 }}
          >
            <div className="heatmap-tooltip-pair">
              <strong>{data.codes[hover.i].name}</strong>
              <span className="dim"> × </span>
              <strong>{data.codes[hover.j].name}</strong>
            </div>
            <div className="heatmap-tooltip-val">
              상관계수{" "}
              <span className="num">
                {data.matrix[hover.i][hover.j] == null
                  ? "—"
                  : data.matrix[hover.i][hover.j]!.toFixed(3)}
              </span>
            </div>
            <div className="dim small">클릭 시 {data.codes[hover.i].name} 페이지로 이동</div>
          </div>
        )}
      </div>
    </div>
  );
}
