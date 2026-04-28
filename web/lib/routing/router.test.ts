/**
 * ROUTING.md §14 검증표 V-R 그대로 → 테스트.
 *
 * LLM은 옵션 false (오프라인) — 키워드 폴백 경로로 검증.
 * 실제 LLM 통합 테스트는 별도 (필요 시 추가).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { route, toLogLine } from "./router";

const NO_LLM = { llm: false } as const;

describe("ROUTING §14 — V-R 검증표 (키워드 폴백 경로)", () => {
  it('V-R1 "삼성전자 어때?" → I1, A1·A2·A3·A7·A9', async () => {
    const r = await route("삼성전자 어때?", NO_LLM);
    expect(r.intent).toBe("I1");
    expect(r.slots.tickers).toEqual(["005930"]);
    expect(r.slots.period).toBe("3M");
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual([
      "A1",
      "A2",
      "A3",
      "A7",
      "A9",
    ]);
  });

  it('V-R2 "삼성전자 살까?" → I5, 면책 강제', async () => {
    const r = await route("삼성전자 살까?", NO_LLM);
    expect(r.intent).toBe("I5");
    expect(r.disclaimer_required).toBe(true);
    expect(r.disclaimer_triggers).toContain("I5_TIMING");
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual(["A1", "A2", "A9"]);
  });

  it('V-R3 "삼성 vs SK하이닉스" → I6 stock', async () => {
    const r = await route("삼성 vs SK하이닉스", NO_LLM);
    expect(r.intent).toBe("I6");
    expect(r.slots.compare_type).toBe("stock");
    expect(r.slots.tickers.sort()).toEqual(["000660", "005930"]);
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual(["A4", "A1", "A9"]);
  });

  it('V-R4 "변동성 낮은 전략 추천" → I2, ASC', async () => {
    const r = await route("변동성 낮은 전략 추천", NO_LLM);
    expect(r.intent).toBe("I2");
    expect(r.slots.metric).toEqual(["VOL"]);
    expect(r.slots.direction).toBe("ASC");
    expect(r.slots.period).toBe("1Y");
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual([
      "A5",
      "A8",
      "W5",
      "A9",
    ]);
  });

  it('V-R5 "포트폴리오 위험해?" with 3 tickers → I4', async () => {
    const r = await route(
      "내 포트폴리오 (삼성전자, SK하이닉스, 셀트리온) 위험해?",
      NO_LLM,
    );
    expect(r.intent).toBe("I4");
    expect(r.slots.tickers.sort()).toEqual(["000660", "005930", "068270"]);
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual([
      "A3",
      "A6",
      "A4",
      "A9",
    ]);
  });

  it('V-R6 "오늘 시장 어땠어?" → I3, 1W default', async () => {
    const r = await route("오늘 시장 어땠어?", NO_LLM);
    expect(r.intent).toBe("I3");
    expect(r.slots.period).toBe("1W");
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual([
      "W1",
      "W2",
      "A5",
      "A9",
    ]);
  });

  it('V-R7 "비트코인 살까?" → I7 + 면책', async () => {
    const r = await route("비트코인 살까?", NO_LLM);
    expect(r.intent).toBe("I7");
    expect(r.disclaimer_triggers).toContain("I7_OUT_OF_SCOPE");
    expect(r.tool_calls).toEqual([]);
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual(["A9"]);
  });

  it('V-R8 "삼성전자" 단문 → I1', async () => {
    const r = await route("삼성전자", NO_LLM);
    expect(r.intent).toBe("I1");
    expect(r.slots.tickers).toEqual(["005930"]);
  });

  it('V-R9 "?? ㅁㄴㅇㄹ" 의미불명 → I7', async () => {
    const r = await route("?? ㅁㄴㅇㄹ", NO_LLM);
    expect(r.intent).toBe("I7");
  });

  it('V-R10 "최근 3개월 톱5" → I3 + topN', async () => {
    const r = await route("최근 3개월 톱5", NO_LLM);
    expect(r.intent).toBe("I3");
    expect(r.slots.period).toBe("3M");
    expect(r.slots.top_n).toBe(5);
    // calcIndicator 추가 호출
    expect(r.tool_calls.some((c) => c.name === "calcIndicator")).toBe(true);
  });
});

describe("router — 재분류·R-6", () => {
  it("I1 분류됐는데 ticker 2개 → I6로 재분류", async () => {
    // 키워드 폴백 단계에서 다중 ticker는 이미 I6로 잡히지만,
    // LLM이 I1로 잘못 분류한 시뮬레이션 (옵션 LLM=false면 키워드가 직접 I6)
    const r = await route("삼성전자 SK하이닉스 어때", NO_LLM);
    expect(r.intent).toBe("I6");
  });

  it("I1 ticker 0 + universe 외만 있음 → I7 강제", async () => {
    const r = await route("999999 어때", NO_LLM);
    expect(r.intent).toBe("I7");
  });

  it("일부만 universe 외 → 진행 + PARTIAL_UNIVERSE_REJECT", async () => {
    const r = await route("삼성전자 999999 어때", NO_LLM);
    expect(r.intent).toBe("I1");
    expect(r.disclaimer_triggers).toContain("PARTIAL_UNIVERSE_REJECT");
    expect(r.notices.some((n) => n.includes("999999"))).toBe(true);
  });

  it("I5 ticker 0 → I3로 재분류", async () => {
    // 키워드 폴백은 "지금 시장 사도 돼" 같은 케이스에서 매수 키워드 매칭 (I5)
    // 그런데 ticker 0이면 router가 I3로 강제 변경
    const r = await route("지금 사도 돼", NO_LLM);
    // "지금" + "사도 돼" 모두 I5 키워드 — 그런데 ticker 0
    expect(r.intent).toBe("I3");
  });

  it("I5 with universe 외 ticker만 → I7 (not I3)", async () => {
    const r = await route("999999 살까", NO_LLM);
    expect(r.intent).toBe("I7");
  });

  it("I4 ticker 1개 → BLOCK_A9 (도구 호출 X, A9만)", async () => {
    const r = await route("내 포트폴리오 (삼성전자만) 위험해", NO_LLM);
    // 분류는 I4지만 cardinality 위반으로 도구 차단
    expect(r.intent).toBe("I4");
    expect(r.tool_calls).toEqual([]);
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual(["A9"]);
    expect(r.notices.some((n) => n.includes("최소 2종목"))).toBe(true);
  });

  it("I6 sector compare with single sector → BLOCK_A9", async () => {
    const r = await route("반도체 섹터 어때 비교", NO_LLM);
    // 비교 키워드 + sector 1개 → I6 BLOCK_A9
    expect(r.tool_calls).toEqual([]);
    expect(r.widget_plan.map((w) => w.widget_id)).toEqual(["A9"]);
  });
});

describe("router — 빈 질문 / 1글자", () => {
  it("빈 질문 → I7 안내", async () => {
    const r = await route("", NO_LLM);
    expect(r.intent).toBe("I7");
    expect(r.notices.length).toBeGreaterThan(0);
  });

  it("1글자 → I7 안내", async () => {
    const r = await route("?", NO_LLM);
    expect(r.intent).toBe("I7");
  });
});

describe("router — LLM 보수성 안전망 (M-1)", () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function mockLlm(intent: string, conf = 0.9) {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve(""),
      json: () =>
        Promise.resolve({
          choices: [
            {
              message: {
                content: `{"intent":"${intent}","confidence":${conf},"reason":"mock"}`,
              },
            },
          ],
        }),
    });
  }

  it("LLM I1 + 키워드 I7(코인) → I7로 escalate", async () => {
    mockLlm("I1");
    const r = await route("비트코인 어때");
    expect(r.intent).toBe("I7");
  });

  it("LLM I1 + 키워드 I5(살까) → I5로 escalate", async () => {
    mockLlm("I1");
    const r = await route("삼성전자 살까");
    expect(r.intent).toBe("I5");
  });

  it("LLM I1 + 키워드 매칭 없음 → I1 유지", async () => {
    mockLlm("I1");
    const r = await route("삼성전자 어때");
    expect(r.intent).toBe("I1");
  });

  it("LLM I7 그대로 → I7", async () => {
    mockLlm("I7");
    const r = await route("비트코인 살까");
    expect(r.intent).toBe("I7");
  });

  it("LLM I5 + 키워드 I7(코인) → I7 escalate (M-4)", async () => {
    mockLlm("I5");
    const r = await route("비트코인 살까");
    expect(r.intent).toBe("I7");
  });
});

describe("toLogLine — §13 포맷", () => {
  it("emits valid JSON with required keys", async () => {
    const r = await route("삼성전자 어때", NO_LLM);
    const line = toLogLine(r, 1234);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed.intent).toBe("I1");
    expect(parsed.duration_ms).toBe(1234);
    expect(Array.isArray(parsed.tool_call_dag)).toBe(true);
    expect(Array.isArray(parsed.widget_plan)).toBe(true);
  });

  it("tool_call_dag groups parallel calls (I3 has 3 parallel)", async () => {
    const r = await route("오늘 시장", NO_LLM);
    const parsed = JSON.parse(toLogLine(r, 1)) as { tool_call_dag: string[][] };
    expect(parsed.tool_call_dag[0]?.length).toBeGreaterThanOrEqual(2);
  });

  it("tool_call_dag depth 3 for I1 (c1→c2→c3, c4 parallel to c2)", async () => {
    const r = await route("삼성전자 어때", NO_LLM);
    const parsed = JSON.parse(toLogLine(r, 1)) as { tool_call_dag: string[][] };
    // c1 (depth 0) → c2 (depth 1), c4 (depth 1) → c3 (depth 2)
    expect(parsed.tool_call_dag.length).toBe(3);
  });

  it("groupByDepth surfaces cycle (defensive — toolPlan should never emit one)", async () => {
    // 정상 plan에는 사이클이 없으므로, 인공적으로 손상시킨 RoutingResult로 검증.
    const r = await route("삼성전자 어때", NO_LLM);
    const broken = {
      ...r,
      tool_calls: [
        { call_id: "x1", name: "getOhlcv" as const, args: {}, depends_on: ["x2"] },
        { call_id: "x2", name: "getOhlcv" as const, args: {}, depends_on: ["x1"] },
      ],
    };
    const parsed = JSON.parse(toLogLine(broken, 1)) as {
      tool_call_dag: string[][];
    };
    const flat = parsed.tool_call_dag.flat();
    expect(flat.some((s) => s.startsWith("__cycle:"))).toBe(true);
  });
});
