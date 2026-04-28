/**
 * GET /api/health — 운영 헬스체크.
 *
 * 응답:
 *   - 200: { status: "ok", ollama: "up"|"down", uptime_s, version }
 *   - 503: ollama down 상태에서도 next는 살아있음 → 200으로 반환하되 ollama=down 표기
 *
 * cron이 5분마다 폴링해 Ollama 다운 / next 다운을 감지.
 */

const STARTED_AT = Date.now();

export const dynamic = "force-dynamic";

export async function GET() {
  const ollama = await checkOllama();
  return new Response(
    JSON.stringify({
      status: "ok",
      ollama,
      uptime_s: Math.floor((Date.now() - STARTED_AT) / 1000),
      ts: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

async function checkOllama(): Promise<"up" | "down"> {
  const base = process.env.LLM_BASE ?? "http://localhost:11434/v1";
  const url = base.replace(/\/v1\/?$/, "") + "/api/tags";
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return res.ok ? "up" : "down";
  } catch {
    return "down";
  } finally {
    clearTimeout(t);
  }
}
