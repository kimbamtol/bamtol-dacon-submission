import { describe, expect, it } from "vitest";
import {
  extractTitle,
  headTailTruncate,
  normalizeHtml,
  normalizePaste,
  stripHtml,
} from "./readability";

describe("stripHtml", () => {
  it("script/style 블록 제거", () => {
    const html =
      "<div>본문</div><script>alert(1)</script><style>.x{}</style><p>다음</p>";
    const out = stripHtml(html);
    expect(out).not.toMatch(/alert/);
    expect(out).not.toMatch(/\.x\{/);
    expect(out).toMatch(/본문/);
    expect(out).toMatch(/다음/);
  });

  it("<br> + 블록 닫힘 → 줄바꿈", () => {
    const out = stripHtml("a<br>b<p>c</p>d");
    expect(out).toMatch(/a\nb/);
    expect(out).toMatch(/c\nd/);
  });

  it("HTML 엔티티 디코드", () => {
    expect(stripHtml("AT&amp;T")).toBe("AT&T");
    expect(stripHtml("&lt;tag&gt;")).toBe("<tag>");
    expect(stripHtml("&#65;")).toBe("A");
    expect(stripHtml("&#x41;")).toBe("A");
    expect(stripHtml("&nbsp;hi")).toBe("hi");
  });

  it("연속 공백 압축", () => {
    expect(stripHtml("<p>a   b\t\tc</p>")).toBe("a b c");
  });

  it("R3-07 회귀: 공백 끼인 빈 줄 패턴(\\n \\n \\n) 정리", () => {
    // Wikipedia-류 노이즈 샘플: 줄바꿈 사이 공백·탭만 남는 빈 줄
    const html = "<p>본문 시작</p>\n \n \n\n \n\n<p>본문 끝</p>";
    const out = stripHtml(html);
    // 결과에 공백+줄바꿈만 남은 빈 줄이 있으면 안 됨
    expect(out).not.toMatch(/\n[ \t]+\n/);
    // 3개 이상 연속 줄바꿈도 없어야
    expect(out).not.toMatch(/\n{3,}/);
    expect(out).toContain("본문 시작");
    expect(out).toContain("본문 끝");
  });
});

describe("extractTitle", () => {
  it("<title> 우선", () => {
    const html = "<title>페이지</title><h1>다른 제목</h1>";
    expect(extractTitle(html)).toBe("페이지");
  });

  it("og:title 가 <title>보다 우선", () => {
    const html = '<meta property="og:title" content="OG 제목"/><title>페이지</title>';
    expect(extractTitle(html)).toBe("OG 제목");
  });

  it("title 없으면 h1 폴백", () => {
    expect(extractTitle("<h1>제목 1</h1>")).toBe("제목 1");
  });

  it("아무것도 없으면 null", () => {
    expect(extractTitle("<p>본문만</p>")).toBeNull();
  });
});

describe("headTailTruncate", () => {
  it("짧은 텍스트는 그대로", () => {
    const r = headTailTruncate("짧은 본문");
    expect(r.truncated).toBe(false);
    expect(r.text).toBe("짧은 본문");
  });

  it("초과 시 앞 N + 뒤 M + 중간 생략 표시", () => {
    const long = "a".repeat(2500);
    const r = headTailTruncate(long, 1000, 300);
    expect(r.truncated).toBe(true);
    expect(r.text.startsWith("a".repeat(1000))).toBe(true);
    expect(r.text.endsWith("a".repeat(300))).toBe(true);
    expect(r.text).toMatch(/중간 \d/);
    // 길이는 head + tail + 생략 표시 길이
    expect(r.text.length).toBeLessThan(long.length);
  });
});

describe("normalizePaste", () => {
  it("CR/LF · 탭 정리", () => {
    const m = normalizePaste("line1\r\nline2\t\tcol");
    expect(m.source).toBe("paste");
    expect(m.text).toBe("line1\nline2 col");
    expect(m.truncated).toBe(false);
  });
});

describe("normalizeHtml", () => {
  it("title + 본문 추출", () => {
    const m = normalizeHtml(
      '<title>기사 제목</title><body><p>본문 첫 줄</p><p>둘째 줄</p></body>',
      "https://example.com/article",
    );
    expect(m.source).toBe("url");
    expect(m.url).toBe("https://example.com/article");
    expect(m.title).toBe("기사 제목");
    expect(m.text).toMatch(/본문 첫 줄/);
    expect(m.text).toMatch(/둘째 줄/);
  });
});
