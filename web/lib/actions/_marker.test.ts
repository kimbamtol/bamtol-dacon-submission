import { describe, it, expect } from "vitest";
import { stripChatBody, extractMarkerJson, stripFences } from "./_marker";

describe("stripChatBody", () => {
  it("removes complete ACTION envelope but keeps surrounding body", () => {
    // envelope 자체만 제거 — 양쪽 \n은 보존되어 \n\n. \n{3,} 패턴은 3개 이상만 collapse.
    const text =
      "본문 한 줄\n<<<ACTION:abc123>>>{\"kind\":\"no_action\",\"explanation\":\"x\"}<<<END:abc123>>>\n끝";
    expect(stripChatBody(text)).toBe("본문 한 줄\n\n끝");
  });

  it("returns empty string when only ACTION envelope (no body)", () => {
    const text =
      "<<<ACTION:abc>>>{\"kind\":\"recommend_stock\",\"code\":\"005930\",\"explanation\":\"...\"}<<<END:abc>>>";
    expect(stripChatBody(text)).toBe("");
  });

  it("preserves all spaces — single and multiple — body whitespace is NOT normalized", () => {
    // 본 함수는 공백 정규화를 하지 않는다. (NULL byte sentinel만 청소 — 별도 it로 검증)
    // #13에서 처음 본 `/ +/g` 패턴은 사실 `/\0+/g` (NULL byte) — DONE_SENTINEL 청소 로직이었음.
    expect(stripChatBody("hello world")).toBe("hello world");
    expect(stripChatBody("hello   world")).toBe("hello   world");
    expect(stripChatBody("안녕 하세요")).toBe("안녕 하세요");
    expect(stripChatBody("RSI 14 기준 과매도")).toBe("RSI 14 기준 과매도");
  });

  it("strips NULL byte runs (DONE_SENTINEL leak from streamChat.ts)", () => {
    // streamChat.ts의 DONE_SENTINEL은 "\0__DONE__" — 정상 흐름에선 stripChatBody까지
    // 도달 안 하지만 SSE 누설 시 안전망.
    // 본 함수의 NULL byte run 제거는 단독 검증 (별도 step `__DONE__` trailing 제거와
    // 무관하게). 회귀 방어 — 이 동작이 향후 누군가 "다중 공백 정규화"로 잘못 바꿀
    // 위험을 차단한다.
    expect(stripChatBody("a\0b")).toBe("ab");
    expect(stripChatBody("본문\0\0\0텍스트")).toBe("본문텍스트");
  });

  it("collapses 3+ blank lines to 2 (paragraph break)", () => {
    expect(stripChatBody("a\n\n\n\nb")).toBe("a\n\nb");
    expect(stripChatBody("a\n\nb")).toBe("a\n\nb"); // 2개는 보존
  });

  it("strips trailing __DONE__ sentinel residue", () => {
    expect(stripChatBody("본문 __DONE__")).toBe("본문");
  });

  it("strips dangling START marker (END 누락) — START 이후 모두 cut", () => {
    const text = "본문\n<<<ACTION:abc>>>{\"kind\":\"no_action\"";
    expect(stripChatBody(text)).toBe("본문");
  });

  it("strips dangling END marker", () => {
    expect(stripChatBody("본문<<<END:abc>>>")).toBe("본문");
  });

  it("strips bare JSON action object (LLM이 마커 없이 JSON만 누설)", () => {
    const text = '본문\n{"kind":"recommend_stock","code":"005930","explanation":"x"}\n끝';
    expect(stripChatBody(text)).toBe("본문\n\n끝");
  });

  it("strips ```json``` codefence in body", () => {
    const text = "본문\n```json\n{\"kind\":\"no_action\"}\n```\n끝";
    expect(stripChatBody(text)).toBe("본문\n\n끝");
  });
});

describe("stripFences", () => {
  it("strips leading ```json and trailing ```", () => {
    expect(stripFences("```json\n{\"a\":1}\n```")).toBe('{"a":1}');
  });

  it("strips bare ``` fences", () => {
    expect(stripFences("```\n{\"a\":1}\n```")).toBe('{"a":1}');
  });

  it("returns content unchanged when no fences", () => {
    expect(stripFences('{"a":1}')).toBe('{"a":1}');
  });
});

describe("extractMarkerJson", () => {
  const NONCE = "abc123";

  it("extracts JSON between ACTION/END markers", () => {
    const text = `<<<ACTION:${NONCE}>>>{"kind":"no_action"}<<<END:${NONCE}>>>`;
    const r = extractMarkerJson(text, NONCE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.raw).toBe('{"kind":"no_action"}');
  });

  it("strips codefences inside marker", () => {
    const text = `<<<ACTION:${NONCE}>>>\`\`\`json\n{"kind":"no_action"}\n\`\`\`<<<END:${NONCE}>>>`;
    const r = extractMarkerJson(text, NONCE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.raw).toBe('{"kind":"no_action"}');
  });

  it("returns no_marker when ACTION marker absent", () => {
    const r = extractMarkerJson("그냥 본문", NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("no_marker");
  });

  it("returns marker_mismatch when nonce differs", () => {
    const text = "<<<ACTION:other>>>{}<<<END:other>>>";
    const r = extractMarkerJson(text, NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("marker_mismatch");
  });

  it("returns marker_mismatch when END absent", () => {
    const text = `<<<ACTION:${NONCE}>>>{"kind":"no_action"}`;
    const r = extractMarkerJson(text, NONCE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("marker_mismatch");
  });

  it("rejects nonce that is too short or non-alphanum", () => {
    expect(extractMarkerJson("text", "ab").ok).toBe(false);
    expect(extractMarkerJson("text", "abc!").ok).toBe(false);
  });
});
