/**
 * Tool 결과를 LLM 프롬프트용으로 요약·축약.
 *
 * 정책 (handoff §0 가드 — "raw 배열은 첫 5개로 truncate"):
 *   - 모든 배열은 첫 5개만 + `...+N more` 표기
 *   - 부동소수는 4자리 반올림
 *   - bars (OHLCV)는 첫 1개 + 마지막 1개만 (시각화 외에는 LLM이 raw bar를 분석할 필요 X)
 *   - matrix (correlation NxN)는 차원만 + 평균 절대 상관
 *   - close 시리즈도 첫 5개만
 */

const MAX_ARRAY = 5;

/**
 * 도구 결과 객체를 깊이 우선 truncate한다.
 *
 * 부수효과 X — 새 객체 반환.
 */
export function summarizeToolResult(value: unknown): unknown {
  return walk(value, 0);
}

function walk(v: unknown, depth: number): unknown {
  if (depth > 6) return "[...]";
  if (v == null) return v;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return v;
    if (Number.isInteger(v)) return v;
    return Math.round(v * 10000) / 10000;
  }
  if (typeof v !== "object") return v;
  if (Array.isArray(v)) {
    return summarizeArray(v, depth);
  }
  const obj = v as Record<string, unknown>;

  // OHLCV 결과 특수 처리: bars 배열은 첫·끝 + n
  if ("bars" in obj && Array.isArray(obj.bars)) {
    const bars = obj.bars as unknown[];
    const compact = bars.length <= 2
      ? bars.map((b) => walk(b, depth + 1))
      : [walk(bars[0], depth + 1), `...+${bars.length - 2} bars`, walk(bars[bars.length - 1], depth + 1)];
    return {
      ...mapEntries(obj, (k, vv) =>
        k === "bars" ? compact : k === "closes" ? truncateCloses(vv) : walk(vv, depth + 1),
      ),
    };
  }

  // matrix (NxN) 특수 처리
  if (
    Array.isArray(obj.matrix) &&
    obj.matrix.length > 0 &&
    Array.isArray((obj.matrix as unknown[][])[0])
  ) {
    const m = obj.matrix as number[][];
    const N = m.length;
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const v = m[i][j];
        if (typeof v === "number" && Number.isFinite(v)) {
          sum += Math.abs(v);
          cnt++;
        }
      }
    }
    const meanAbs = cnt > 0 ? sum / cnt : 0;
    return {
      ...mapEntries(obj, (k, vv) =>
        k === "matrix"
          ? { dim: `${N}x${N}`, mean_abs_corr: Math.round(meanAbs * 10000) / 10000 }
          : walk(vv, depth + 1),
      ),
    };
  }

  return mapEntries(obj, (_k, vv) => walk(vv, depth + 1));
}

function truncateCloses(v: unknown): unknown {
  if (!Array.isArray(v)) return v;
  if (v.length <= MAX_ARRAY) return v.map((x) => walk(x, 0));
  return [
    ...v.slice(0, MAX_ARRAY).map((x) => walk(x, 0)),
    `...+${v.length - MAX_ARRAY} more`,
  ];
}

function summarizeArray(arr: unknown[], depth: number): unknown[] {
  if (arr.length <= MAX_ARRAY) {
    return arr.map((x) => walk(x, depth + 1));
  }
  return [
    ...arr.slice(0, MAX_ARRAY).map((x) => walk(x, depth + 1)),
    `...+${arr.length - MAX_ARRAY} more`,
  ];
}

function mapEntries(
  obj: Record<string, unknown>,
  fn: (k: string, v: unknown) => unknown,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[k] = fn(k, v);
  return out;
}

export const __test = { MAX_ARRAY };
