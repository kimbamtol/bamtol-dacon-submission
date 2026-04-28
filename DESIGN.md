# DESIGN.md — 디자인 토큰·레이아웃·인터랙션 (라이트 + Linear 방식)

> 작성일: 2026-04-26 (v4 — 2026-04-27 라이트 우선 + 사이드바 전환)
> **참조 방향**: 주식백로그 류의 **밝은 분위기 + 좌측 메뉴**를 골조로, [Linear](https://linear.app) method의 **위계·절제·정밀 타이포**를 디테일에 적용.
> 한 줄로: "주식백로그의 인상, Linear의 디테일."

---

## 0. 핵심 원칙 (Linear method)

1. **Restraint over decoration** — 모든 게 강조면 아무것도 강조 X. 화면의 90%는 회색 톤, 10%만 색·강조.
2. **Hierarchy through typography, not color** — 위계는 폰트 굵기·크기·tracking으로 만든다. 색은 의미(상승·하락·인용)에만 쓴다.
3. **Density without crowding** — 작은 폰트·좁은 간격이지만 line-height·letter-spacing을 정밀하게 조정해 답답하지 않게.
4. **Border is invisible, surface tells elevation** — 1px 강한 테두리 X. `rgba(255,255,255,0.06)` 미세 border + surface 색 한 단계로 elevation.
5. **Motion is feedback, not decoration** — 200ms `cubic-bezier(0.16, 1, 0.3, 1)`. 의미 없는 motion 금지.
6. **Asymmetry over symmetry** — 좌측 강조·우측 보조 같은 **의도된 비대칭**. 모든 카드가 똑같으면 시선 흐름이 죽는다.

---

## 1. 색 토큰

### 1.1 라이트 모드 (기본 — 주식백로그 톤 + Linear 회색 정밀화)

| 토큰 | 값 | 용도 |
|---|---|---|
| `--bg-base` | `#FFFFFF` | 페이지 배경 (메인 컨텐츠 영역) |
| `--bg-sidebar` | `#F7F8FA` | 좌측 사이드바 배경 (페이지 배경과 미세 대비) |
| `--bg-surface` | `#FFFFFF` | 카드 배경 |
| `--bg-surface-2` | `#F4F5F8` | 카드 hover · 한 단계 elevation |
| `--bg-elevated` | `#FFFFFF` | 모달 · 드롭다운 (그림자로 elevation) |
| `--bg-muted` | `#F0F1F4` | 미세 강조 영역 (active 메뉴 등) |
| `--border-subtle` | `rgba(15, 17, 23, 0.06)` | 카드 외곽 (거의 invisible) |
| `--border-default` | `rgba(15, 17, 23, 0.10)` | 그리드 라인 · 입력 |
| `--border-emphasis` | `rgba(15, 17, 23, 0.18)` | 강조 외곽 (focus 시) |
| `--text-primary` | `#0F1011` | 본문·헤드라인 |
| `--text-secondary` | `#5C606A` | 라벨·메타 |
| `--text-tertiary` | `#8A8F98` | 비활성·보조 |

### 1.2 다크 모드 (보조 — 향후 토글)

| 토큰 | 값 |
|---|---|
| `--bg-base` | `#08090A` |
| `--bg-sidebar` | `#0C0D0F` |
| `--bg-surface` | `#111214` |
| `--bg-surface-2` | `#1A1B1E` |
| `--bg-elevated` | `#202125` |
| `--bg-muted` | `#1A1B1E` |
| `--border-subtle` | `rgba(255, 255, 255, 0.06)` |
| `--border-default` | `rgba(255, 255, 255, 0.10)` |
| `--text-primary` | `#F7F8F8` |
| `--text-secondary` | `#8A8F98` |
| `--text-tertiary` | `#62666D` |

### 1.3 시맨틱 색 (절제된 채도 — Linear 풍)

`VISUALIZATION.md §2.1`을 갱신해 채도 낮춘 톤으로:

| 의미 | 라이트 (기본) | 다크 | 용도 |
|---|---|---|---|
| **positive (상승)** | `#1E9E5E` | `#4CB782` | 수익률 + |
| **negative (하락)** | `#D33A3A` | `#EB5757` | 수익률 − |
| **neutral** | `#5C606A` | `#8A8F98` | 0 근사 · 비교 기준선 |
| **brand / citation** | `#4F58B8` | `#5E6AD2` (Linear 보라) | 인용 · 링크 · focus · 데이터 보조선 |
| **highlight (선택·이상치)** | `#B8761A` | `#E2A445` | 사용자 선택 · outlier · threshold 돌파 |
| **warning** | `#C8950F` | `#F2C94C` | 운영 경고 (면책 X) |
| **disclaimer (면책)** | text `#5C606A` / bg `rgba(15,17,23,0.03)` | text `#8A8F98` / bg `rgba(255,255,255,0.04)` | A9 면책 — 회색 |

**원칙**: positive/negative는 **눈에 튀지 않는 채도** (Tailwind green-500의 #22C55E보다 한 톤 어둡고 차분). 강조는 brand 보라 1색만 — 흩뿌리지 않는다.

---

## 2. 타이포그래피

### 2.1 폰트 스택

```css
--font-sans: "Inter Display", "Inter", "Pretendard Variable", "Pretendard", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans KR", sans-serif;
--font-mono: "JetBrains Mono", "SF Mono", ui-monospace, monospace;
```

- 기본은 **Inter Display + Pretendard** (영·한 동시). 한국어 본문은 자동으로 Pretendard fallback.
- 수치는 모두 **JetBrains Mono** + `tabular-nums`.

### 2.2 폰트 사이즈 + tracking (Linear 정밀 조정)

```css
/* body */
font-size: 13px;
line-height: 1.55;
letter-spacing: -0.011em;   /* Linear 본문 표준 */

/* heading */
font-size: 17px;            /* 또는 20px */
line-height: 1.3;
letter-spacing: -0.022em;   /* Linear 헤드라인 표준 — 좁히기 */
font-weight: 510;           /* 600보다 살짝 가벼운 — Inter Display 510 사용 */
```

| 토큰 | px | line | tracking | weight | 용도 |
|---|---|---|---|---|---|
| `--text-xs` | 11 | 14 | `0` | 500 | 데이터 셀 보조 |
| `--text-sm` | 12 | 16 | `0` | 400 | 표 본문·메타 |
| `--text-base` | 13 | 1.55em | `-0.011em` | 400 | 카드 본문 |
| `--text-md` | 14 | 1.5em | `-0.011em` | 400 | A9 본문 |
| `--text-lg` | 15 | 1.4em | `-0.014em` | 510 | 위젯 헤더 강조 수치 |
| `--text-xl` | 17 | 1.3em | `-0.018em` | 510 | A9 헤드라인 |
| `--text-2xl` | 22 | 1.25em | `-0.022em` | 560 | 페이지 타이틀 (드물게) |

**핵심**: Bold 700 거의 사용 X. Linear는 `510~560`만 써서 강조 — 위계가 강하지만 시끄럽지 않다.

### 2.3 위젯 헤더 처리 (Linear 풍)

대문자 caps 금지. 대신:
- 위젯명: `text-secondary` 색 + `text-sm` + weight 500
- 위젯 ID `[W2]`: `text-tertiary` + `font-mono` + 작게
- 메타 (오른쪽): `text-tertiary`

---

## 3. 간격 (4px base — Linear)

Linear는 8px 그리드보다 **4px base**로 더 정밀. 카드는 12·16, 컴포넌트 내부는 8·12.

| 토큰 | px | 용도 |
|---|---|---|
| `--space-1` | 4 | 인라인 미세 |
| `--space-2` | 8 | 셀 패딩 (기본) |
| `--space-3` | 12 | 카드 padding (기본) |
| `--space-4` | 16 | 카드 padding (여유) |
| `--space-5` | 20 | 섹션 내부 |
| `--space-6` | 24 | 섹션 간 |
| `--space-8` | 32 | 페이지 가장자리 |
| `--space-10` | 40 | 페이지 섹션 분리 |

기본 카드 padding `16px`(`--space-4`), 카드 간 gap `12px`(`--space-3`). 페이지 가장자리 `32px`(`--space-8`).

---

## 4. 라운드 (8px 통일)

| 토큰 | px | 용도 |
|---|---|---|
| `--radius-md` | 8 | 카드·버튼·입력 (Linear 표준) |
| `--radius-lg` | 12 | 모달 |
| `--radius-pill` | 9999 | 칩 |

**핵심**: 라운드를 다양하게 쓰지 않는다. **8px 하나로 통일** + 모달만 12px + 칩만 pill. 다양한 라운드는 "AI 디자인" 신호.

---

## 5. 그림자 (라이트 — 절제, 다크 — X)

**라이트 모드 (기본)**: 그림자도 절제 — 카드는 1px 미세 border로 분리하고, hover·모달에서만 그림자 사용.

| 토큰 | 값 | 용도 |
|---|---|---|
| `--shadow-card` | `0 1px 2px rgba(15, 17, 23, 0.04)` | 카드 기본 (선택적, 사이드바와 거리감용) |
| `--shadow-hover` | `0 2px 8px rgba(15, 17, 23, 0.06)` | 카드 hover |
| `--shadow-elevated` | `0 12px 32px rgba(15, 17, 23, 0.10)` | 모달 · 드롭다운 |

원칙: 카드 기본 그림자는 **써도 안 써도 됨**. border만으로 충분하면 그림자 0. "스큐어모픽 떡칠" 금지.

**다크 모드**: 그림자 X — surface 색 한 단계(`--bg-surface-2`)로 elevation 표현.

---

## 6. 레이아웃 그리드

### 6.1 페이지 구조 (사이드바 + 메인)

```
┌──────────┬──────────────────────────────────────────┐
│ Sidebar  │  Header (h: 48px) — 검색 · 기준일         │
│ (220px)  ├──────────────────────────────────────────┤
│          │  ┌─ W0 (full-width, 발견 3개) ─────────┐ │
│ 로고     │  └────────────────────────────────────┘ │
│ ─────    │  ┌─ W1 ─┐ ┌─ W2 ──────────────────┐    │
│ 메뉴     │  ├─ W3 ┤ ├─ W4 ──────────────────┤    │
│ ─────    │  ├─ W5 ┤ ├─ W6 ──────────────────┤    │
│ 워치리스트│  └─────┘ └────────────────────────┘    │
│ ─────    │                                          │
│ 내 전략  │                                          │
│ ─────    │                                          │
│ 설정     │                                          │
└──────────┴──────────────────────────────────────────┘
```

**사이드바 (220px 폭 고정)**
- 배경: `--bg-sidebar` (페이지 배경과 미세 대비)
- 우측 1px `--border-subtle`
- padding: 16px 12px
- 섹션 구성 (위→아래):
  1. **로고 영역** (h: 48px) — 헤더와 baseline 정렬
  2. **메뉴** — 대시보드 / 종목 탐색 / 전략 비교 / 워치리스트 / 발견 로그
  3. **워치리스트** (3~5종목 미니 리스트) — 종목명 + 수익률
  4. **내 전략** (3 전략) — 전략명 + 샤프
  5. **하단 고정** — 설정 / Gemma 4 상태 (text-tertiary, 11px)

**메뉴 항목 스타일**
- 높이 32px, padding 0 10px, radius 6px
- 기본: text `--text-secondary`, 13px, weight 400
- hover: bg `--bg-muted`, text `--text-primary`
- active: bg `--bg-muted`, text `--text-primary`, **좌측 2px brand 인디케이터** (의도된 비대칭)

**메인 컨텐츠**
- **W0**: `min-height: clamp(160px, 22vh, 220px)`, full-width
- 좌측 컬럼 W1·W3·W5: **300px 폭 고정**
- 우측 컬럼 W2·W4·W6: 가변 폭
- 행 높이: 220px 기본
- gap: 12px (`--space-3`)
- 페이지 가장자리: 24px (사이드바와 분리되니 32px → 24px로 축소)

### 6.2 의도된 비대칭 (`§0 원칙 6` 적용)

- W0의 첫 카드만 **brand 색 left border 3px**, 나머지 2개는 plain → 시선이 첫 카드로 자연스럽게.
- 좌측 컬럼 너비를 우측의 1/3 (300px : ~900px) → 명확한 주·종.
- W2 섹터 셀 크기에 살짝 차이 (시총 가중) → 균일 격자 회피.
- A9 헤드라인은 **다른 위젯보다 한 단계 큰 폰트** (`--text-xl`) → 답변의 결론이 시선을 가장 먼저 잡음.

### 6.3 답변 대시보드 레이아웃

A9 항상 최상단 full-width. 그 아래 근거 위젯 1~4개:

| 근거 위젯 수 | 레이아웃 |
|---|---|
| 1 | full-width |
| 2 | 2-column equal |
| 3 | left: 1 / right: 2 stacked (의도된 비대칭) — 또는 3 equal |
| 4 | 2x2 |

### 6.4 브레이크포인트

`VISUALIZATION.md §6.1` 인용.

---

## 7. Progressive Disclosure 패턴

`CONCEPT.md §모순 해결` 그대로. Linear 방식 추가:

### 7.1 종합 대시보드

- 카드 첫 화면에 **핵심 1지표만 큼직하게** + 보조 메타는 작게.
- hover 시 surface 색 한 단계 (`--bg-surface-2`) — 외곽선 X.
- click 시 답변 대시보드 즉시 생성.

### 7.2 답변 대시보드

- A9 헤드라인: `--text-xl` + weight 510 — 결론이 가장 먼저.
- 본문: `--text-md`, `text-secondary` 색 (헤드라인보다 살짝 어둡게) → 위계 분명.
- 면책: `text-secondary` + 좌측 1px brand 보라 indicator (1px만, 굵게 X).
- 인용 [Aㅇ]: brand 색, hover 시 해당 위젯 highlight 펄스 (200ms 1회).

### 7.3 Hover 표준 (Linear 풍)

| 요소 | hover |
|---|---|
| 카드 | `--bg-surface-2`로 전환 (200ms cubic-bezier) — outline 변화 X |
| 데이터 포인트 | 마커 1.15× + 툴팁 (Linear 풍 작은 카드, 8px padding) |
| 위젯 ID 인용 | brand 색 → highlight 색 1.5초 펄스 |
| 칩 | border `--border-emphasis` |

---

## 8. 인터랙션 transition (Linear easing)

```css
--ease-out: cubic-bezier(0.16, 1, 0.3, 1);   /* Linear 표준 */
--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
```

| 종류 | duration | easing |
|---|---|---|
| Hover (배경·색) | 150ms | `--ease-out` |
| 카드 fade-in | 200ms | `--ease-out` |
| 답변 재조립 | 위젯당 200ms, stagger 40ms | `--ease-out` |
| 모달 | 240ms | `--ease-out` |
| `prefers-reduced-motion` | 모든 transition 0ms | — |

---

## 9. 컴포넌트 토큰

### 9.1 카드 (위젯 컨테이너)

```css
background: var(--bg-surface);
border: 1px solid var(--border-subtle);
border-radius: 8px;
padding: 16px;
transition: background 150ms var(--ease-out);
```

### 9.2 버튼

| 종류 | 배경 | 텍스트 | hover |
|---|---|---|---|
| Primary | `--text-primary` (반전) | `--bg-base` | opacity 0.9 |
| Secondary | `transparent` | `--text-primary` | `--bg-surface-2` |
| Ghost | `transparent` | `--text-secondary` | `--bg-surface-2` + text primary |

높이 28px / 32px (기본). 라운드 8px. 강조 weight 510.

### 9.3 칩

```css
height: 28px;
padding: 0 12px;
background: var(--bg-surface-2);
border: 1px solid var(--border-subtle);
border-radius: 9999px;
font-size: 12px;
color: var(--text-secondary);
hover: border var(--border-emphasis), color var(--text-primary)
```

### 9.4 입력 (검색바)

```css
height: 36px;
background: var(--bg-surface);
border: 1px solid var(--border-default);
border-radius: 8px;
padding: 0 12px;
font-size: 14px;
focus: border var(--brand)  /* 2px outline X — 1px border 색 변경만 */
```

---

## 10. "AI 디자인 티" 회피 체크리스트

본 문서의 토큰을 따랐다면 다음이 자동으로 충족된다. 위반 시 디자인 회귀.

| ID | 체크 | 이유 |
|---|---|---|
| **D1** | Tailwind 기본 팔레트 hex 직접 사용 0회 | Linear 풍 회색이 SSoT |
| **D2** | 카드 모두 동일 padding·라운드·border (다양화 X) | 다양화는 시끄러움 — 위계는 폰트가 |
| **D3** | 본문 weight `400~510`만 사용. 700 bold 0회 | 강조는 색·크기·tracking으로 |
| **D4** | 강조 색은 brand 1색만 (`#5E6AD2`). 보라·파랑·청록 섞기 X | 강조 흩뿌리기 금지 |
| **D5** | 1px 강한 border 0회 (`rgba(_, _, _, 0.06)` 미세 border만) | 카드는 surface 색으로 분리 |
| **D6** | 페이지에 의도된 비대칭 ≥ 1곳 (W0 첫 카드 / 좌우 폭 / A9 폰트 크기) | 균일 그리드 회피 |
| **D7** | 모든 motion 200ms cubic-bezier(0.16,1,0.3,1) | "튕기는" easing 금지 |
| **D8** | 헤드라인 letter-spacing `-0.018em` 이하 (좁히기) | Linear 풍 헤드라인 |
| **D9** | 수치는 항상 mono + tabular-nums | 정렬 깨지면 AI 티 |
| **D10** | 본문 letter-spacing `-0.011em` (Inter 기본 보정) | 한국어·영어 함께 자연스러움 |

---

## 11. 검증

| ID | 검증 | 실패 시 |
|---|---|---|
| **V-D1** | 모든 색은 §1·§2 토큰. hex 직접 사용 0회 | CSS lint 차단 |
| **V-D2** | spacing 토큰은 §3 4px base. 컴포넌트 고정 치수는 §6.1·§9 | warning |
| **V-D3** | 라운드는 8/12/pill 외 X | lint |
| **V-D4** | 다크 모드 그림자 0회 | lint |
| **V-D5** | 폰트 weight `400/500/510/560` 외 X (700 금지) | lint |
| **V-D6** | 수치 `.num`은 mono + tabular-nums + tracking 0 | snapshot |
| **V-D7** | "AI 티 회피 체크리스트" §10 D1~D10 통과 | 디자인 리뷰 차단 |
| **V-D8** | 다크 모드 텍스트 대비 ≥4.5:1 (WCAG AA) | 자동 검사 |

---

## 관련 문서

- `VISUALIZATION.md §2` — 차트 색 시맨틱 (본 문서 §1.3 갱신본을 참조하도록 동기화 필요)
- `INSIGHT.md §1·§3.4` — A9 마크업 (본 문서 §7.2)
- `WIDGETS.md §1` — 위젯 라인업 (본 문서 §6.1)
- `CONCEPT.md §모순 해결` — Progressive Disclosure
- `glossary.md §5` — 시각화 용어
- 외부: [Linear method](https://linear.app/method) — 디자인 철학 원전
