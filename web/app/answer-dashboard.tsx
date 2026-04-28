"use client";

/**
 * AnswerDashboard — AnswerResponse + A9 SSE 상태 시각화.
 *
 * 본 컴포넌트는:
 *   - A9Headline: 헤드라인 + 본문(스트리밍 토큰 점진 렌더) + 인용 위젯 chips
 *   - WidgetRenderer 그리드: A1~A8 + 재사용 W1·W2·W5
 *   - DisclaimerPanel: INSIGHT.md §3 정확 문구 + 토글
 *   - 디버그 패널 (slots / DAG / widget plan / raw tool_results)
 */

import type {
  AnswerResponse,
  Intent,
  ToolCall,
  WidgetPlanItem,
} from "@/lib/routing/types";
import { TRIGGER_TEXT, type InsightTrigger } from "@/lib/llm/disclaimers";
import { WidgetRenderer } from "./answer-widgets";
import type { A9State } from "./client-shell";

const INTENT_LABEL: Record<Intent, string> = {
  I1: "STOCK_DIAGNOSIS · 단일 종목 진단",
  I2: "STRATEGY_RECOMMENDATION · 전략 추천",
  I3: "MARKET_OVERVIEW · 시장 전반",
  I4: "PORTFOLIO_RISK · 포트폴리오 리스크",
  I5: "TIMING_ADVICE · 타이밍 조언",
  I6: "COMPARISON · 비교",
  I7: "OUT_OF_SCOPE · 영역 외",
};

/** I-9 — Skills/위젯 plan 태그 메인 노출. widget_id → 사용자 친화 한국어 라벨. */
const SKILL_LABEL: Record<string, string> = {
  A1: "시계열 차트",
  A2: "기술적 지표",
  A3: "리스크 지표",
  A4: "비교 매트릭스",
  A5: "순위·이상치",
  A6: "상관관계",
  A7: "변동성·모멘텀",
  A8: "백테스트",
  W1: "시장 지수",
  W2: "섹터 히트맵",
  W5: "전략 5축",
};

/** §3.4 critical — 토글 미적용. */
const CRITICAL_TRIGGERS: ReadonlySet<string> = new Set([
  "T9",
  "T-I7",
  "T-I5",
  "T2",
]);

export function AnswerDashboard({
  question,
  result,
  a9,
}: {
  question: string;
  result: AnswerResponse;
  a9: A9State;
}) {
  const evidenceWidgets = result.widget_plan.filter((w) => w.widget_id !== "A9");
  const gridClass = `answer-grid answer-grid-${Math.min(evidenceWidgets.length, 4)}`;
  return (
    <>
      <A9Panel question={question} result={result} a9={a9} />
      {evidenceWidgets.length > 0 ? (
        <SkillTagBar widgets={evidenceWidgets} slots={result.slots} />
      ) : null}
      {evidenceWidgets.length > 0 ? (
        <section className={gridClass}>
          {evidenceWidgets.map((w) => (
            <WidgetRenderer
              key={w.widget_id}
              widget_id={w.widget_id}
              uses={w.uses ?? []}
              tool_results={result.tool_results}
              slots_tickers={result.slots.tickers}
            />
          ))}
        </section>
      ) : null}
      {a9.done && a9.validation_warnings.length > 0 ? (
        <ValidationBanner warnings={a9.validation_warnings} />
      ) : null}
      {a9.triggers.length > 0 ? (
        <DisclaimerPanel triggers={a9.triggers as InsightTrigger[]} />
      ) : null}
      {result.notices.length > 0 ? (
        <NoticesPanel notices={result.notices} />
      ) : null}
      <details className="debug-panel">
        <summary>
          <span className="muted">디버그</span>
          <span className="dim num">
            routing {result.timings.routing_ms}ms · execute{" "}
            {result.timings.execute_ms}ms
            {a9.duration_ms != null ? ` · A9 ${a9.duration_ms}ms` : ""}
          </span>
        </summary>
        <div className="debug-body">
          <SlotsPanel result={result} />
          {result.tool_calls.length > 0 ? (
            <ToolPlanPanel
              tool_calls={result.tool_calls}
              tool_results={result.tool_results}
            />
          ) : null}
          {result.widget_plan.length > 1 ? (
            <WidgetPlanPanel widget_plan={result.widget_plan} />
          ) : null}
          {a9.done ? <A9DebugPanel a9={a9} /> : null}
          {result.tool_calls.length > 0 ? (
            <ToolResultsPanel
              tool_calls={result.tool_calls}
              tool_results={result.tool_results}
            />
          ) : null}
        </div>
      </details>
    </>
  );
}

/**
 * A9 헤드라인 + 본문 — 토큰 스트리밍 점진 렌더.
 *
 * 본문 첫 줄(굵은 헤드라인 마크다운 `**...**`)을 헤드라인으로 분리, 나머지를 본문으로.
 * 스트리밍 중에는 부분 마크다운이라 분리가 안정적이지 않을 수 있으므로 전체를 하나의
 * pre-line 블록으로 렌더하되, **bold** 패턴은 첫 줄만 강조 처리.
 */
function A9Panel({
  question,
  result,
  a9,
}: {
  question: string;
  result: AnswerResponse;
  a9: A9State;
}) {
  const { headline, rest } = splitHeadline(a9.body);
  const placeholderHeadline =
    result.intent === "I7"
      ? "현재 분석 범위 외 질문입니다."
      : `의도: ${INTENT_LABEL[result.intent]}`;
  // I-8 + I-10: fallback 시 카드 톤·아이콘·헤드라인 강조.
  const cardClass = a9.fallback
    ? "card answer-headline a9-card a9-card-fallback"
    : "card answer-headline a9-card";
  const headlineClass = a9.fallback ? "a9-headline a9-headline-fallback" : "a9-headline";
  return (
    <section className={cardClass}>
      <div className="card-header">
        <div className="card-title">
          <span className="a9-badge" aria-label="AI 합성 응답">
            <span className="a9-badge-dot">✦</span>AI 합성
          </span>
          <span className="widget-id">A9</span>
          <span className="a9-card-title-text">AI 해설</span>
          {!a9.done ? <span className="a9-pulse">●</span> : null}
          {a9.fallback ? <span className="a9-fallback-chip">⚠ LLM 미가동</span> : null}
        </div>
        <div className="card-meta">
          source: {result.intent_source} · conf {result.confidence.toFixed(2)}
          {a9.fallback ? <span className="dim"> · fallback</span> : null}
        </div>
      </div>
      <div className="a9-q muted">&ldquo;{question}&rdquo;</div>
      <div className={headlineClass}>
        {a9.fallback ? <span className="a9-fallback-icon" aria-hidden="true">⚠</span> : null}
        {headline ?? (a9.body.length === 0 ? placeholderHeadline : headline)}
      </div>
      {rest ? (
        <div className="a9-body">
          {renderBodyWithCitations(rest, new Set(a9.citations))}
        </div>
      ) : a9.body.length === 0 && !a9.done ? (
        <div className="a9-body muted">Gemma 4 합성 중&hellip;</div>
      ) : null}
    </section>
  );
}

/**
 * I-9 — Skills/위젯 plan 태그를 답변 메인에 chip으로 노출.
 *
 * widget_plan(answer-grid에 렌더되는 위젯들)을 한국어 친화 라벨로 매핑하고,
 * 슬롯의 기간(period) / 주요 metric을 함께 표시해 "어떤 분석이 사용됐는지"를 명시한다.
 */
function SkillTagBar({
  widgets,
  slots,
}: {
  widgets: readonly WidgetPlanItem[];
  slots: AnswerResponse["slots"];
}) {
  const period = slots.period ?? null;
  const metrics = slots.metric.slice(0, 2);
  return (
    <section className="skill-tag-bar" aria-label="이 답변에 사용된 분석">
      <span className="skill-tag-prefix">사용 분석</span>
      {widgets.map((w) => (
        <span className="skill-chip" key={w.widget_id}>
          <span className="skill-chip-id num">{w.widget_id}</span>
          <span className="skill-chip-label">
            {SKILL_LABEL[w.widget_id] ?? w.widget_id}
          </span>
        </span>
      ))}
      {period ? (
        <span className="skill-chip skill-chip-meta">
          <span className="skill-chip-id num">기간</span>
          <span className="skill-chip-label num">{period}</span>
        </span>
      ) : null}
      {metrics.map((m) => (
        <span className="skill-chip skill-chip-meta" key={`m-${m}`}>
          <span className="skill-chip-id num">metric</span>
          <span className="skill-chip-label num">{m}</span>
        </span>
      ))}
    </section>
  );
}

/** 본문에서 첫 굵은 헤드라인(`**...**`)을 추출. 없으면 첫 줄 fallback. */
function splitHeadline(body: string): { headline: string | null; rest: string } {
  if (body.length === 0) return { headline: null, rest: "" };
  const trimmed = body.trimStart();
  // **headline** 패턴 — 첫 줄 한정
  const boldMatch = /^\*\*([^*\n]+?)\*\*\s*\n*/.exec(trimmed);
  if (boldMatch) {
    return {
      headline: boldMatch[1].trim(),
      rest: trimmed.slice(boldMatch[0].length).trim(),
    };
  }
  // # heading
  const hashMatch = /^#{1,3}\s+(.+?)\s*\n+/.exec(trimmed);
  if (hashMatch) {
    return {
      headline: hashMatch[1].trim(),
      rest: trimmed.slice(hashMatch[0].length).trim(),
    };
  }
  // fallback: 첫 줄
  const nl = trimmed.indexOf("\n");
  if (nl === -1) {
    // 한 줄만 도착 — 전부 헤드라인으로 표시
    return { headline: trimmed, rest: "" };
  }
  return {
    headline: trimmed.slice(0, nl).trim(),
    rest: trimmed.slice(nl + 1).trim(),
  };
}

/** 본문에서 `[A1]` 같은 인용을 강조 chip으로 렌더. */
function renderBodyWithCitations(
  body: string,
  validIds: Set<string>,
): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const re = /\[([A-Z][0-9]+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(body)) !== null) {
    if (m.index > last) parts.push(body.slice(last, m.index));
    const id = m[1];
    const cls = validIds.has(id) ? "citation-chip ok" : "citation-chip warn";
    parts.push(
      <span key={key++} className={cls}>
        {id}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return parts;
}

function ToolResultsPanel({
  tool_calls,
  tool_results,
}: {
  tool_calls: readonly ToolCall[];
  tool_results: Record<string, unknown>;
}) {
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>도구 결과
        </div>
        <div className="card-meta">
          {Object.keys(tool_results).length}/{tool_calls.length} executed
        </div>
      </div>
      <div className="results-list">
        {tool_calls.map((c) => {
          const r = tool_results[c.call_id];
          return (
            <details key={c.call_id} className="result-row">
              <summary>
                <span className="num result-id">{c.call_id}</span>
                <span className="result-name">{c.name}</span>
                <span className="result-summary muted">{summarize(r)}</span>
              </summary>
              <pre className="result-raw">
                <code>{stringify(r)}</code>
              </pre>
            </details>
          );
        })}
      </div>
    </section>
  );
}

function summarize(r: unknown): string {
  if (r == null) return "—";
  if (typeof r !== "object") return String(r);
  const obj = r as Record<string, unknown>;
  if ("error" in obj) return `error: ${String(obj.error)}`;
  if ("items" in obj && Array.isArray(obj.items)) {
    return `items: ${obj.items.length}`;
  }
  if ("sectors" in obj && Array.isArray(obj.sectors)) {
    return `sectors: ${obj.sectors.length}`;
  }
  if ("groups" in obj && Array.isArray(obj.groups)) {
    return `groups: ${obj.groups.length}`;
  }
  if ("matrix" in obj && Array.isArray(obj.matrix)) {
    const m = obj.matrix as unknown[][];
    return `matrix: ${m.length}×${m.length}`;
  }
  if ("kospi" in obj) return "market index";
  return Object.keys(obj).slice(0, 3).join(", ");
}

function stringify(r: unknown): string {
  return JSON.stringify(
    r,
    (_k, v) => {
      if (Array.isArray(v) && v.length > 8) {
        return [...v.slice(0, 5), `…+${v.length - 5} more`];
      }
      if (typeof v === "number" && !Number.isInteger(v)) {
        return Math.round(v * 10000) / 10000;
      }
      return v;
    },
    2,
  );
}

function SlotsPanel({ result }: { result: AnswerResponse }) {
  const { slots } = result;
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>슬롯
        </div>
        <div className="card-meta">ROUTING §5</div>
      </div>
      <div className="kv-grid">
        <KV k="tickers" v={slots.tickers.length ? slots.tickers.join(", ") : "—"} />
        <KV
          k="strategies"
          v={slots.strategies.length ? slots.strategies.join(", ") : "—"}
        />
        <KV k="period" v={slots.period ?? "—"} />
        <KV k="metric" v={slots.metric.length ? slots.metric.join(", ") : "—"} />
        <KV k="compare_type" v={slots.compare_type ?? "—"} />
        <KV k="cardinality" v={String(slots.cardinality)} />
        <KV k="direction" v={slots.direction} />
        <KV
          k="rejected"
          v={slots.rejected_tickers.length ? slots.rejected_tickers.join(", ") : "—"}
        />
        <KV k="top_n" v={slots.top_n != null ? String(slots.top_n) : "—"} />
      </div>
    </section>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="kv-row">
      <span className="kv-key">{k}</span>
      <span className="kv-val num">{v}</span>
    </div>
  );
}

function ToolPlanPanel({
  tool_calls,
  tool_results,
}: {
  tool_calls: readonly ToolCall[];
  tool_results: Record<string, unknown>;
}) {
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>도구 호출 DAG
        </div>
        <div className="card-meta">{tool_calls.length} calls</div>
      </div>
      <div className="dag-list">
        {tool_calls.map((c) => {
          const r = tool_results[c.call_id];
          const isError =
            r != null && typeof r === "object" && "error" in (r as object);
          return (
            <div className="dag-row" key={c.call_id}>
              <span className="dag-id num">{c.call_id}</span>
              <span className="dag-name">{c.name}</span>
              <span className={`dag-status ${isError ? "neg" : "pos"}`}>
                {isError ? "✗" : "✓"}
              </span>
              <span className="dag-deps num dim">
                {c.depends_on.length === 0 ? "root" : `← ${c.depends_on.join(",")}`}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function WidgetPlanPanel({
  widget_plan,
}: {
  widget_plan: readonly WidgetPlanItem[];
}) {
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>위젯 plan
        </div>
        <div className="card-meta">R-1 · {widget_plan.length}/5</div>
      </div>
      <div className="chip-row">
        {widget_plan.map((w) => (
          <span className="chip" key={w.widget_id}>
            <span className="num">{w.widget_id}</span>
            {w.uses && w.uses.length > 0 ? (
              <span className="dim num"> ← {w.uses.join(",")}</span>
            ) : null}
          </span>
        ))}
      </div>
    </section>
  );
}

/**
 * INSIGHT.md §3 — 면책 블록. critical은 항상 직접 노출, 나머지는 상위 3개+토글.
 */
function DisclaimerPanel({ triggers }: { triggers: readonly InsightTrigger[] }) {
  const primary: InsightTrigger[] = [];
  const hidden: InsightTrigger[] = [];
  for (const t of triggers) {
    if (CRITICAL_TRIGGERS.has(t) || primary.length < 3) primary.push(t);
    else hidden.push(t);
  }
  return (
    <section className="card disclaimer">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>면책
        </div>
        <div className="card-meta">{triggers.length} triggers</div>
      </div>
      <ul className="disclaimer-list">
        {primary.map((t) => (
          <li key={t}>
            <span className="dim num">[{t}]</span> {TRIGGER_TEXT[t]}
          </li>
        ))}
      </ul>
      {hidden.length > 0 ? (
        <details className="disclaimer-toggle">
          <summary className="muted">+ {hidden.length}개 데이터 한계 — 자세히 보기</summary>
          <ul className="disclaimer-list">
            {hidden.map((t) => (
              <li key={t}>
                <span className="dim num">[{t}]</span> {TRIGGER_TEXT[t]}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

const VALIDATION_TEXT: Record<string, string> = {
  forbidden_expression:
    "AI 본문에 단정형 권유·미래 단정 표현이 검출되었습니다 — 본문은 참고용으로만 사용하세요.",
  citation_issue:
    "AI 본문 인용에 검증 경고가 있습니다 — 위젯 ID와 일치 여부를 직접 확인하세요.",
  low_citation_rate:
    "본문 단언 대비 위젯 인용 비율이 낮습니다 (<80%) — 단언의 근거를 직접 검토하세요.",
};

function ValidationBanner({ warnings }: { warnings: readonly string[] }) {
  return (
    <section className="card disclaimer">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>AI 합성 검증 경고
        </div>
        <div className="card-meta">{warnings.length} warnings</div>
      </div>
      <ul className="disclaimer-list">
        {warnings.map((w) => (
          <li key={w}>
            <span className="dim num">[{w}]</span>{" "}
            {VALIDATION_TEXT[w] ?? w}
          </li>
        ))}
      </ul>
    </section>
  );
}

function NoticesPanel({ notices }: { notices: readonly string[] }) {
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>안내
        </div>
        <div className="card-meta">{notices.length} notices</div>
      </div>
      <ul className="notice-list">
        {notices.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
    </section>
  );
}

function A9DebugPanel({ a9 }: { a9: A9State }) {
  const issues = a9.citation_issues ?? [];
  const forb = a9.forbidden ?? [];
  const warns = a9.validation_warnings ?? [];
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">·</span>A9 검증
        </div>
        <div className="card-meta">
          {a9.fallback ? "fallback" : warns.length > 0 ? "warn" : "ok"} ·{" "}
          {a9.duration_ms}ms
        </div>
      </div>
      <div className="kv-grid">
        <KV k="citations" v={a9.citations.join(", ") || "—"} />
        <KV k="citation_issues" v={String(issues.length)} />
        <KV k="forbidden_matches" v={String(forb.length)} />
        <KV k="warnings" v={warns.join(", ") || "—"} />
      </div>
      {issues.length > 0 ? (
        <ul className="notice-list">
          {issues.map((i, k) => (
            <li key={k} className="dim num">
              {JSON.stringify(i)}
            </li>
          ))}
        </ul>
      ) : null}
      {forb.length > 0 ? (
        <ul className="notice-list">
          {forb.map((f, k) => (
            <li key={k} className="neg num">
              [#{f.rule_id} {f.pattern}] {f.snippet}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
