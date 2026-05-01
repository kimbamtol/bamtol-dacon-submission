/**
 * StockNote Postgres pool — server-only.
 *
 * Phase 0 ETL이 적재한 `stock_prices` 테이블에서 OHLCV를 읽는다.
 * 연결 정보는 `STOCKNOTE_DATABASE_URL` (없으면 도커 컴포즈 dev 기본값).
 *
 * 사용처는 route handler / server component만. 클라이언트 번들 금지.
 */

import { Pool, type PoolConfig } from "pg";

export type DbInterval = "1M" | "5M" | "30M" | "1H" | "1D" | "1W" | "1MO";

export type OhlcvRow = {
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const DEFAULT_URL =
  process.env.STOCKNOTE_DATABASE_URL ??
  "postgres://stocknote:stocknote_dev@localhost:5432/stocknote";

let POOL: Pool | null = null;

export function getPool(): Pool {
  if (!POOL) {
    const config: PoolConfig = {
      connectionString: DEFAULT_URL,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 2_000,
    };
    POOL = new Pool(config);
  }
  return POOL;
}

/**
 * code(006자리) + interval + (선택) 기간 → OHLCV 행. 시간 ASC.
 *
 * `from`/`to`는 UTC ISO 또는 timestamp. 미지정 시 전체.
 */
export async function fetchOhlcvByCode(
  code: string,
  interval: DbInterval,
  opts: { from?: Date; to?: Date; limit?: number } = {},
): Promise<OhlcvRow[]> {
  const conds: string[] = [
    "s.code = $1",
    "p.interval = $2",
  ];
  const params: unknown[] = [code, interval];
  if (opts.from) {
    params.push(opts.from);
    conds.push(`p.timestamp >= $${params.length}`);
  }
  if (opts.to) {
    params.push(opts.to);
    conds.push(`p.timestamp <= $${params.length}`);
  }
  // 1Y 5m이 종목당 ~19,500봉 → 안전 cap 50,000.
  const limit = opts.limit && opts.limit > 0 ? Math.min(opts.limit, 50000) : 1500;
  params.push(limit);

  const sql = `
    SELECT p.timestamp, p.open, p.high, p.low, p.close, p.volume
    FROM stock_prices p
    JOIN stocks s ON s.id = p.stock_id
    WHERE ${conds.join(" AND ")}
    ORDER BY p.timestamp DESC
    LIMIT $${params.length}
  `;
  const res = await getPool().query<{
    timestamp: Date;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: string;
  }>(sql, params);

  return res.rows
    .map((r) => ({
      timestamp: r.timestamp,
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    }))
    .reverse();
}

/**
 * 모든 종목의 최근 2봉(일봉)을 한 쿼리로. 등락 계산용.
 *
 * 반환 Map<code, { last, prev }> — last/prev 모두 있는 종목만 포함.
 */
export async function fetchAllDailyQuotes(): Promise<
  Map<string, { last: OhlcvRow; prev: OhlcvRow }>
> {
  const sql = `
    SELECT code, timestamp, open, high, low, close, volume, rn
    FROM (
      SELECT s.code, p.timestamp, p.open, p.high, p.low, p.close, p.volume,
             ROW_NUMBER() OVER (PARTITION BY s.code ORDER BY p.timestamp DESC) AS rn
      FROM stock_prices p
      JOIN stocks s ON s.id = p.stock_id
      WHERE p.interval = '1D'
    ) t
    WHERE t.rn <= 2
    ORDER BY code, timestamp ASC
  `;
  const res = await getPool().query<{
    code: string;
    timestamp: Date;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: string;
    rn: string;
  }>(sql);

  const buckets = new Map<string, OhlcvRow[]>();
  for (const r of res.rows) {
    const row: OhlcvRow = {
      timestamp: r.timestamp,
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    };
    let arr = buckets.get(r.code);
    if (!arr) {
      arr = [];
      buckets.set(r.code, arr);
    }
    arr.push(row);
  }
  const out = new Map<string, { last: OhlcvRow; prev: OhlcvRow }>();
  for (const [code, rows] of buckets) {
    if (rows.length >= 2) {
      out.set(code, { prev: rows[0], last: rows[1] });
    }
  }
  return out;
}
