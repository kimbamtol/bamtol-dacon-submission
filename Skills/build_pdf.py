#!/usr/bin/env python3
"""Skills 패키지 PDF 빌드 — 표지 + 파일별 페이지 분리 + 헤더에 파일명."""

from pathlib import Path
import markdown
from weasyprint import HTML, CSS

ROOT = Path(__file__).parent

TEAM = "주식하는 밤톨이"
SUBTITLE = "Skills.md 패키지"
EVENT = "데이콘 월간 해커톤 — 투자 데이터 시각화"

FILES = [
    ("Skills.md", "Skills.md — 인덱스"),
    ("01-analysis-rules.md", "01 — 분석 규칙 카탈로그"),
    ("02-metric-definitions.md", "02 — 지표 계산 규칙"),
    ("03-viz-selection.md", "03 — 시각화 선택 기준"),
    ("04-insight-triggers.md", "04 — 인사이트 생성 규칙"),
    ("05-report-flow.md", "05 — 리포트 구성 흐름"),
    ("ADR-005-Skills-묶음-zip-제출.md", "부록 ① ADR-005 — Skills 묶음 zip 제출"),
    ("ADR-006-Koyfin-AI-코파일럿.md", "부록 ② ADR-006 — Koyfin × AI 코파일럿"),
    ("ADR-008-자산군-어댑터-PoC.md", "부록 ③ ADR-008 — 자산군 어댑터 PoC"),
    ("ADR-009-멀티마켓-시각화-universe-확장.md", "부록 ④ ADR-009 — 멀티마켓 시각화 universe 확장"),
]

md = markdown.Markdown(extensions=["tables", "fenced_code"])

cover_html = f"""
<section class="cover">
  <div class="cover-inner">
    <div class="cover-event">{EVENT}</div>
    <h1 class="cover-team">{TEAM}</h1>
    <div class="cover-subtitle">{SUBTITLE}</div>
  </div>
</section>
"""

sections = [cover_html]
for fname, display in FILES:
    md.reset()
    body = md.convert((ROOT / fname).read_text(encoding="utf-8"))
    sections.append(
        f'<section class="doc" data-name="{display}">'
        f'<div class="running-name">{display}</div>'
        f"{body}"
        f"</section>"
    )

html_doc = f"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>Skills — {TEAM}</title></head>
<body>{''.join(sections)}</body></html>
"""

css = CSS(
    string="""
@page {
  size: A4;
  margin: 22mm 18mm 20mm 18mm;
  @top-right {
    content: string(running-name);
    font-family: "NanumSquare_ac", "NanumSquare", sans-serif;
    font-size: 9pt;
    color: #888;
  }
  @bottom-center {
    content: counter(page);
    font-family: "NanumSquare_ac", sans-serif;
    font-size: 9pt;
    color: #888;
  }
}
@page cover {
  margin: 0;
  @top-right { content: none; }
  @bottom-center { content: none; }
}
html, body {
  font-family: "NanumSquare_ac", "NanumSquare", sans-serif;
  font-size: 10pt;
  line-height: 1.55;
  color: #1a1d24;
}
section.cover {
  page: cover;
  width: 210mm;
  height: 297mm;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
}
.cover-inner {
  text-align: center;
  padding: 0 15mm;
  width: 100%;
  word-break: keep-all;
}
.cover-event {
  font-size: 11pt;
  letter-spacing: 0.04em;
  color: #555;
  margin-bottom: 18mm;
}
.cover-team {
  font-size: 32pt;
  font-weight: 700;
  letter-spacing: 0;
  margin: 0 0 8mm 0;
  color: #1a1d24;
  white-space: nowrap;
}
.cover-subtitle {
  font-size: 13pt;
  color: #4F58B8;
  letter-spacing: 0.02em;
}
section.doc {
  page-break-before: always;
  string-set: running-name attr(data-name);
}
.running-name { display: none; string-set: running-name content(); }
h1 {
  font-size: 18pt;
  margin: 0 0 6mm 0;
  padding-bottom: 3mm;
  border-bottom: 1.5pt solid #1a1d24;
  page-break-after: avoid;
}
h2 {
  font-size: 13pt;
  margin: 8mm 0 3mm 0;
  page-break-after: avoid;
  color: #1a1d24;
}
h3 {
  font-size: 11pt;
  margin: 5mm 0 2mm 0;
  page-break-after: avoid;
  color: #333;
}
p { margin: 0 0 2.5mm 0; }
ul, ol { margin: 0 0 3mm 6mm; padding: 0; }
li { margin-bottom: 1mm; }
blockquote {
  border-left: 2pt solid #ccc;
  margin: 0 0 3mm 0;
  padding: 1mm 0 1mm 4mm;
  color: #555;
  font-style: italic;
}
table {
  border-collapse: collapse;
  width: 100%;
  margin: 2mm 0 4mm 0;
  font-size: 9pt;
  page-break-inside: avoid;
}
th, td {
  border: 0.5pt solid #d0d0d0;
  padding: 1.5mm 2mm;
  text-align: left;
  vertical-align: top;
}
th {
  background: #f5f5f7;
  font-weight: 700;
}
code {
  font-family: "D2Coding", "DejaVu Sans Mono", "Consolas", monospace;
  font-size: 9pt;
  background: #f5f5f7;
  padding: 0.5mm 1mm;
  border-radius: 1mm;
}
pre {
  background: #f5f5f7;
  border: 0.4pt solid #e0e0e0;
  border-radius: 1.5mm;
  padding: 3mm;
  margin: 2mm 0 4mm 0;
  overflow-x: auto;
  page-break-inside: avoid;
}
pre code {
  background: transparent;
  padding: 0;
  font-size: 8.5pt;
  line-height: 1.45;
}
hr {
  border: none;
  border-top: 0.5pt solid #ddd;
  margin: 6mm 0;
}
strong { font-weight: 700; color: #1a1d24; }
a { color: #4F58B8; text-decoration: none; }
"""
)

out = ROOT / "Skills_주식하는_밤톨이.pdf"
HTML(string=html_doc, base_url=str(ROOT)).write_pdf(str(out), stylesheets=[css])
size_kb = out.stat().st_size // 1024
print(f"생성: {out.name} ({size_kb} KB)")
