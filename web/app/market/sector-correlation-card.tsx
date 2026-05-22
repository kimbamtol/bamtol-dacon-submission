"use client";

/**
 * 섹터 상관관계 카드 — AI 액션(show_sector_corr)로 인라인 렌더되는 동적 위젯.
 *
 * 동작:
 *  - /api/market/correlation?sector=<섹터>를 호출해 부분 매트릭스 페치
 *  - 종목 수가 적으므로 CELL을 크게(20px), 한 화면에 깔끔히 보이도록
 *  - 셀 클릭 → 행 종목 /stock/[code] 이동 (기존 패턴 일치)
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CorrelationMatrix, CorrelationCell } from "@/lib/market/correlation";

// 종목 수에 따라 셀 크기 — 너무 크지도 작지도 않게.
function pickCellSize(n: number): number {
  if (n <= 6) return 36;
  if (n <= 9) return 30;
  if (n <= 14) return 24;
  return 20;
}
const LABEL_W = 96;
const LABEL_H = 84;
const PAD = 12;

const NEG = [211, 58, 58];
const NEU = [240, 242, 247];
const POS = [30, 158, 94];

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function rgbStr(rgb: number[]): string {
  return `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
}

function colorFor(v: CorrelationCell, median: number): string {
  if (v == null) return "#f3f4f6";
  if (v < 0) {
    const t = Math.min(1, Math.abs(v));
    return rgbStr([lerp(NEU[0], NEG[0], t), lerp(NEU[1], NEG[1], t), lerp(NEU[2], NEG[2], t)]);
  }
  if (v < median) return rgbStr(NEU);
  const t = Math.min(1, Math.max(0, (v - median) / Math.max(1e-6, 1 - median)));
  return rgbStr([lerp(NEU[0], POS[0], t), lerp(NEU[1], POS[1], t), lerp(NEU[2], POS[2], t)]);
}

type Props = {
  sector: string;
};

export function SectorCorrelationCard({ sector }: Props) {
  const [data, setData] = useState<CorrelationMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<{ i: number; j: number; x: number; y: number } | null>(null);
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let aborted = false;
    setLoading(true);
    setError(null);
    setData(null);
    fetch(`/api/market/correlation?sector=${encodeURIComponent(sector)}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) throw new Error("해당 섹터에 2종 이상의 분석 가능 종목이 없습니다");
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
  }, [sector]);

  const stats = useMemo(() => data?.stats, [data]);

  return (
    <section className="card heatmap-card sector-corr-card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">SCO</span>관련 종목 — {sector} 섹터 상관 히트맵
        </div>
        <div className="card-meta dim">
          {data ? `${data.codes.length}종목 × 1Y 일수익률 Pearson` : "AI 액션으로 생성"}
          <span>·</span>
          <button
            type="button"
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.delete("show_corr");
              router.replace(url.pathname + url.search);
            }}
            className="link-underline"
            aria-label="섹터 상관 카드 닫기"
          >
            닫기
          </button>
        </div>
      </div>
      <div className="heatmap-card-body sector-corr-body">
        {loading && <div className="muted heatmap-loading">상관관계 매트릭스 계산 중…</div>}
        {error && (
          <div className="bt-error">
            ⚠ {error}
          </div>
        )}
        {data && stats && (
          <>
            <div className="heatmap-meta dim">
              {data.codes.length}종목 · {data.startDate} ~ {data.endDate} · 중앙값{" "}
              {stats.median.toFixed(2)} · {stats.pairs} pairs
            </div>
            <div className="sector-corr-split">
            <div className="heatmap-scroll" ref={wrapRef}>
              {(() => {
                const N = data.codes.length;
                const CELL = pickCellSize(N);
                const W = LABEL_W + N * CELL + PAD;
                const H = LABEL_H + N * CELL + PAD;
                return (
              <svg
                width={W}
                height={H}
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="xMinYMin meet"
                className="heatmap-svg heatmap-svg-fluid"
                role="img"
                aria-label={`${sector} 섹터 상관 히트맵`}
              >
                {data.codes.map((c, j) => (
                  <text
                    key={`col-${c.code}`}
                    x={LABEL_W + j * CELL + CELL / 2}
                    y={LABEL_H - 6}
                    fontSize={11}
                    transform={`rotate(-45, ${LABEL_W + j * CELL + CELL / 2}, ${LABEL_H - 6})`}
                    fill="#444a57"
                    textAnchor="start"
                  >
                    {c.name.length > 8 ? c.name.slice(0, 7) + "…" : c.name}
                  </text>
                ))}
                {data.codes.map((c, i) => (
                  <text
                    key={`row-${c.code}`}
                    x={LABEL_W - 6}
                    y={LABEL_H + i * CELL + CELL / 2 + 4}
                    fontSize={11}
                    fill="#444a57"
                    textAnchor="end"
                  >
                    {c.name.length > 10 ? c.name.slice(0, 9) + "…" : c.name}
                  </text>
                ))}
                {data.matrix.map((row, i) =>
                  row.map((v, j) => (
                    <rect
                      key={`c-${i}-${j}`}
                      x={LABEL_W + j * CELL}
                      y={LABEL_H + i * CELL}
                      width={CELL - 1.5}
                      height={CELL - 1.5}
                      fill={colorFor(v, stats.median)}
                      stroke={hover && hover.i === i && hover.j === j ? "#1a1d24" : "transparent"}
                      strokeWidth={1.5}
                      style={{ cursor: "pointer" }}
                      onMouseMove={(e) => {
                        const rect = wrapRef.current?.getBoundingClientRect();
                        if (!rect) return;
                        setHover({ i, j, x: e.clientX - rect.left, y: e.clientY - rect.top });
                      }}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => router.push(`/stock/${data.codes[i].code}`)}
                    >
                      <title>
                        {data.codes[i].name} × {data.codes[j].name}:{" "}
                        {v == null ? "데이터 부족" : v.toFixed(3)}
                      </title>
                    </rect>
                  )),
                )}
                {/* 셀 안에 corr 값 (셀 ≥ 30px일 때만) */}
                {CELL >= 30 &&
                  data.matrix.map((row, i) =>
                    row.map((v, j) => {
                      if (v == null) return null;
                      const cx = LABEL_W + j * CELL + (CELL - 1.5) / 2;
                      const cy = LABEL_H + i * CELL + (CELL - 1.5) / 2 + 3;
                      const isStrong = Math.abs(v) > 0.5;
                      return (
                        <text
                          key={`t-${i}-${j}`}
                          x={cx}
                          y={cy}
                          fontSize={9}
                          textAnchor="middle"
                          fill={isStrong ? "#fff" : "#1a1d24"}
                          style={{ pointerEvents: "none", fontVariantNumeric: "tabular-nums" }}
                        >
                          {v.toFixed(2)}
                        </text>
                      );
                    }),
                  )}
              </svg>
                );
              })()}
              {hover && (
                <div className="heatmap-tooltip" style={{ left: hover.x + 12, top: hover.y + 12 }}>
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
                </div>
              )}
            </div>
            <SectorCorrInsights data={data} router={router} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** 부가 정보 패널 — 상위 상관 페어, 분포, 자연어 인사이트. */
function SectorCorrInsights({
  data,
  router,
}: {
  data: CorrelationMatrix;
  router: ReturnType<typeof useRouter>;
}) {
  const insights = useMemo(() => {
    const codes = data.codes;
    const m = data.matrix;
    const N = codes.length;

    // 상삼각 페어 추출
    const pairs: { i: number; j: number; v: number }[] = [];
    const allVals: number[] = [];
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const v = m[i][j];
        if (v == null) continue;
        pairs.push({ i, j, v });
        allVals.push(v);
      }
    }

    // Top 5 (상관 큰 순)
    const top5 = pairs.slice().sort((a, b) => b.v - a.v).slice(0, 5);

    // 가장 독립적: 각 종목별 평균 |corr| 계산 → 가장 낮은 종목
    const meanAbs: { idx: number; mean: number }[] = [];
    for (let i = 0; i < N; i++) {
      let sum = 0;
      let cnt = 0;
      for (let j = 0; j < N; j++) {
        if (i === j) continue;
        const v = m[i][j];
        if (v == null) continue;
        sum += Math.abs(v);
        cnt++;
      }
      if (cnt > 0) meanAbs.push({ idx: i, mean: sum / cnt });
    }
    meanAbs.sort((a, b) => a.mean - b.mean);
    const mostIndependent = meanAbs[0];

    // 분포 통계
    const sorted = allVals.slice().sort((a, b) => a - b);
    const min = sorted[0] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;
    const mean = allVals.length > 0 ? allVals.reduce((s, x) => s + x, 0) / allVals.length : 0;

    return { top5, mostIndependent, min, max, mean, pairsCount: pairs.length };
  }, [data]);

  const topPair = insights.top5[0];
  return (
    <aside className="sector-corr-aside">
      {/* 상위 상관 페어 */}
      <div className="sector-corr-block">
        <div className="sector-corr-block-title">강하게 함께 움직이는 5쌍</div>
        <ul className="sector-corr-pairs">
          {insights.top5.map((p) => {
            const a = data.codes[p.i];
            const b = data.codes[p.j];
            return (
              <li key={`${p.i}-${p.j}`} className="sector-corr-pair">
                <button
                  type="button"
                  className="sector-corr-pair-link"
                  onClick={() => router.push(`/stock/${a.code}`)}
                  title={`${a.name} 페이지로`}
                >
                  {a.name}
                </button>
                <span className="dim">↔</span>
                <button
                  type="button"
                  className="sector-corr-pair-link"
                  onClick={() => router.push(`/stock/${b.code}`)}
                  title={`${b.name} 페이지로`}
                >
                  {b.name}
                </button>
                <span className="sector-corr-pair-val num">{p.v.toFixed(2)}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* 분포 통계 + 범례 */}
      <div className="sector-corr-block">
        <div className="sector-corr-block-title">상관 분포</div>
        <div className="sector-corr-legend">
          <span className="sector-corr-legend-bar" aria-hidden />
          <div className="sector-corr-legend-labels dim">
            <span>−1</span>
            <span>0</span>
            <span>+1</span>
          </div>
        </div>
        <dl className="sector-corr-stats">
          <div><dt className="dim">평균</dt><dd className="num">{insights.mean.toFixed(2)}</dd></div>
          <div><dt className="dim">최소</dt><dd className="num">{insights.min.toFixed(2)}</dd></div>
          <div><dt className="dim">최대</dt><dd className="num">{insights.max.toFixed(2)}</dd></div>
          <div><dt className="dim">유효 페어</dt><dd className="num">{insights.pairsCount}</dd></div>
        </dl>
      </div>

      {/* 자연어 인사이트 */}
      {topPair && insights.mostIndependent && (
        <div className="sector-corr-block sector-corr-insight">
          <div className="sector-corr-block-title">인사이트</div>
          <p>
            <strong>{data.codes[topPair.i].name}</strong>와{" "}
            <strong>{data.codes[topPair.j].name}</strong>가 가장 함께 움직이며
            (상관 <span className="num">{topPair.v.toFixed(2)}</span>),{" "}
            <strong>{data.codes[insights.mostIndependent.idx].name}</strong>
            이(가) 섹터 내에서 가장 독립적으로 움직입니다 (평균 |상관|{" "}
            <span className="num">{insights.mostIndependent.mean.toFixed(2)}</span>).
          </p>
        </div>
      )}
    </aside>
  );
}
