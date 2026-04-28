/**
 * POST /api/answer — 사용자 질문을 받아 라우팅 결과를 반환.
 *
 * 현재는 Step 1~4(정규화·의도분류·슬롯·도구계획)만 수행해 RoutingResult를 그대로
 * 클라이언트에 돌려준다. 후속 단계에서 도구 실행 + A9 합성 + SSE 스트리밍이 추가될
 * 예정 (`ROUTING.md §1 파이프라인` 참조).
 */

import { NextResponse } from "next/server";
import { route, toLogLine } from "@/lib/routing/router";
import { executeTools } from "@/lib/orchestrator/execute";

export const dynamic = "force-dynamic"; // LLM 라이브 호출, 캐싱 X

const MAX_QUESTION_LEN = 200;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json" },
      { status: 400 },
    );
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const question = (body as { question?: unknown }).question;
  if (typeof question !== "string" || question.trim().length === 0) {
    return NextResponse.json(
      { error: "question_required" },
      { status: 400 },
    );
  }
  if (question.length > MAX_QUESTION_LEN) {
    return NextResponse.json(
      { error: "question_too_long", limit: MAX_QUESTION_LEN },
      { status: 400 },
    );
  }

  const t0 = Date.now();
  const result = await route(question);
  const t1 = Date.now();
  const tool_results = executeTools(result);
  const t2 = Date.now();

  // ROUTING §13 1줄 JSON 로그 (라우팅 단계만)
  console.log(toLogLine(result, t1 - t0));

  return NextResponse.json({
    ...result,
    tool_results,
    timings: {
      routing_ms: t1 - t0,
      execute_ms: t2 - t1,
      total_ms: t2 - t0,
    },
  });
}
