/**
 * parseAction — 마커 추출 + Discriminated union 검증.
 */

import { describe, expect, it } from "vitest";
import {
  buildActionGuide,
  parseAction,
  summarizeAction,
  TIMEFRAMES,
  WIDGET_CATALOG,
} from "./schema";

const NONCE = "abc12345";

function wrap(json: string, nonce: string = NONCE) {
  return `여기 본문이다.\n<<<ACTION:${nonce}>>>${json}<<<END:${nonce}>>>`;
}

describe("parseAction — chart_action", () => {
  it("addOverlay RSI ok", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "chart_action",
          ops: [{ op: "addOverlay", indicator: "RSI" }],
          explanation: "추세 강도 확인",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(true);
    if (r.ok && r.action.kind === "chart_action") {
      expect(r.action.ops[0]).toEqual({ op: "addOverlay", indicator: "RSI" });
      expect(r.action.explanation).toBe("추세 강도 확인");
    }
  });

  it("changeTimeframe 5m ok", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "chart_action",
          ops: [{ op: "changeTimeframe", timeframe: "5m" }],
          explanation: "단기 흐름",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(true);
  });

  it("미등록 indicator 거절", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "chart_action",
          ops: [{ op: "addOverlay", indicator: "BOGUS" }],
          explanation: "x",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("unknown_indicator");
  });

  it("미등록 timeframe 거절", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "chart_action",
          ops: [{ op: "changeTimeframe", timeframe: "15m" }],
          explanation: "x",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("unknown_timeframe");
  });

  it("ops 비어있으면 거절", () => {
    const r = parseAction(
      wrap(JSON.stringify({ kind: "chart_action", ops: [], explanation: "x" })),
      NONCE,
    );
    expect(r.ok).toBe(false);
  });

  it("복수 op 허용", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "chart_action",
          ops: [
            { op: "clearOverlays" },
            { op: "addOverlay", indicator: "MA20" },
            { op: "addOverlay", indicator: "BBAND" },
          ],
          explanation: "리셋 후 MA + Bollinger",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(true);
    if (r.ok && r.action.kind === "chart_action") {
      expect(r.action.ops).toHaveLength(3);
    }
  });
});

describe("parseAction — widget_append", () => {
  it("등록 widget ok", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "widget_append",
          sourceId: "A6",
          args: { tickers: ["005930"] },
          explanation: "상관 N×N",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(true);
  });

  it("미등록 widget 거절", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "widget_append",
          sourceId: "X9",
          args: {},
          explanation: "x",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("unknown_widget");
  });
});

describe("parseAction — no_action / analysis_request", () => {
  it("no_action ok", () => {
    const r = parseAction(
      wrap(JSON.stringify({ kind: "no_action", explanation: "단순 답변" })),
      NONCE,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.action.kind).toBe("no_action");
  });

  it("analysis_request ok", () => {
    const r = parseAction(
      wrap(
        JSON.stringify({
          kind: "analysis_request",
          promptContext: "기사가 종목에 미치는 영향",
          needsMaterial: true,
          explanation: "외부 자료 필요",
        }),
      ),
      NONCE,
    );
    expect(r.ok).toBe(true);
  });
});

describe("parseAction — 마커 검증", () => {
  it("nonce 불일치 — marker_mismatch", () => {
    const r = parseAction(wrap(JSON.stringify({ kind: "no_action", explanation: "x" }), "DIFFERENT_NONCE"), NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("marker_mismatch");
  });

  it("마커 없음 — no_marker", () => {
    const r = parseAction("일반 답변에 액션 마커 없음.", NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("no_marker");
  });

  it("끝 마커 누락 — marker_mismatch", () => {
    const text = `<<<ACTION:${NONCE}>>>{"kind":"no_action","explanation":"x"}`;
    const r = parseAction(text, NONCE);
    expect(r.ok).toBe(false);
  });

  it("invalid json", () => {
    const r = parseAction(wrap("{not json"), NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("invalid_json");
  });

  it("nonce 비ASCII 거절", () => {
    const r = parseAction("...", "한글nonce");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("marker_mismatch");
  });

  it("위조된 nonce 마커 — marker_mismatch (감지)", () => {
    const text = `본문\n<<<ACTION:fake>>>{"kind":"no_action","explanation":"x"}<<<END:fake>>>`;
    const r = parseAction(text, NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("marker_mismatch");
  });
});

describe("buildActionGuide / summarizeAction", () => {
  it("guide에 nonce 정확히 포함 + indicator/timeframe 목록", () => {
    const g = buildActionGuide(NONCE);
    expect(g).toContain(`<<<ACTION:${NONCE}>>>`);
    expect(g).toContain(`<<<END:${NONCE}>>>`);
    expect(g).toContain("RSI");
    expect(g).toContain("BBAND");
    for (const tf of TIMEFRAMES) expect(g).toContain(tf);
  });

  it("summarizeAction — chart_action 복수 op 결합", () => {
    const s = summarizeAction({
      kind: "chart_action",
      ops: [
        { op: "addOverlay", indicator: "RSI" },
        { op: "removeOverlay", indicator: "MA20" },
        { op: "changeTimeframe", timeframe: "5m" },
      ],
      explanation: "x",
    });
    expect(s).toContain("+RSI");
    expect(s).toContain("−MA20");
    expect(s).toContain("5m");
  });

  it("WIDGET_CATALOG는 6종", () => {
    expect(WIDGET_CATALOG).toHaveLength(6);
  });
});
