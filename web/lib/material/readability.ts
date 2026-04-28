/**
 * Material readability — 첨부 자료 정규화 (ADR-006 Phase 5).
 *
 * 정책:
 *  - 데모용 — 외부 readability 라이브러리 의존성 없이 정규식 휴리스틱.
 *  - HTML이면: <script>/<style>/<nav>/<header>/<footer>/<aside> 블록 제거,
 *    잔여 태그 strip, HTML 엔티티 디코드, 공백 정리.
 *  - 텍스트면: 그대로 (CR/LF 정리만).
 *  - 토큰 한도(Gemma 27b context window) 보호 → 앞 1500 + "…[중간 N자 생략]…" + 뒤 500.
 *  - title 추출: <title>, og:title, h1 순.
 */

const HEAD_LEN = 1500;
const TAIL_LEN = 500;
const MAX_TITLE = 200;

export type Material = {
  source: "paste" | "url";
  url?: string;
  title?: string;
  text: string;
  /** 원본 길이 (truncate 전). */
  originalLength: number;
  truncated: boolean;
  fetchedAt: string;
};

/** HTML → plain text. */
export function stripHtml(html: string): string {
  let out = html;
  // 1) 보기 안 좋은 블록 통째로 제거
  out = out.replace(/<(script|style|noscript|template|iframe|nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, " ");
  // 2) <br> → 줄바꿈
  out = out.replace(/<br\s*\/?>/gi, "\n");
  // 3) </p>·</div>·</li>·</h\d> 뒤에 줄바꿈
  out = out.replace(/<\/(p|div|li|h[1-6]|tr|article|section)>/gi, "\n");
  // 4) 잔여 태그 제거
  out = out.replace(/<[^>]+>/g, "");
  // 5) HTML 엔티티 디코드 (주요 것만)
  out = decodeEntities(out);
  // 6) 공백 정리
  out = out
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    // 줄바꿈 사이에 공백·탭만 남은 빈 줄 → 단일 줄바꿈으로 (반복 적용)
    .replace(/\n[ \t]+(?=\n)/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return out;
}

const ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  middot: "·",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&([a-zA-Z]+);/g, (_, name: string) => ENTITY_MAP[name] ?? `&${name};`)
    .replace(/&#(\d+);/g, (_, code: string) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : "";
    });
}

/** HTML <title> 또는 og:title 추출. 없으면 h1, 없으면 null. */
export function extractTitle(html: string): string | null {
  const ogMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (ogMatch) return clip(decodeEntities(ogMatch[1]), MAX_TITLE);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) return clip(decodeEntities(titleMatch[1].trim()), MAX_TITLE);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) return clip(stripHtml(h1Match[1]).trim(), MAX_TITLE);
  return null;
}

function clip(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** 앞·뒤 토큰만 보존하는 truncation. */
export function headTailTruncate(text: string, head = HEAD_LEN, tail = TAIL_LEN): {
  truncated: boolean;
  text: string;
} {
  const len = text.length;
  if (len <= head + tail + 32) {
    return { truncated: false, text };
  }
  const omitted = len - head - tail;
  const out =
    text.slice(0, head) +
    `\n\n…[중간 ${omitted.toLocaleString("ko-KR")}자 생략]…\n\n` +
    text.slice(-tail);
  return { truncated: true, text: out };
}

/** 텍스트 입력을 Material로 정규화. */
export function normalizePaste(raw: string): Material {
  const cleaned = raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+(?=\n)/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const trunc = headTailTruncate(cleaned);
  return {
    source: "paste",
    text: trunc.text,
    originalLength: cleaned.length,
    truncated: trunc.truncated,
    fetchedAt: new Date().toISOString(),
  };
}

/** HTML 응답 본문을 Material로 정규화. */
export function normalizeHtml(html: string, url: string): Material {
  const title = extractTitle(html) ?? undefined;
  const text = stripHtml(html);
  const trunc = headTailTruncate(text);
  return {
    source: "url",
    url,
    title,
    text: trunc.text,
    originalLength: text.length,
    truncated: trunc.truncated,
    fetchedAt: new Date().toISOString(),
  };
}

export const __test = { HEAD_LEN, TAIL_LEN };
