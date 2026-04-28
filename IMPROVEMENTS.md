# IMPROVEMENTS.md — 사용자 피드백 + Codex 검토 (2026-04-27)

> 기준: https://bamtol.dev (#20.8 배포 직후, 422 tests pass)
> 본 문서는 Phase 6 개선 사이클의 입력. P0(시연 차질) → P1(중요 UX) → P2(사소).

---

## 1. 사용자 피드백 (1차 — 본 세션, 이미지 1장 + 직접 사용)

### F-1 [P0] 사이드바 nav 죽음
사이드바 5개(`종목 탐색`/`전략 비교`/`워치리스트`/`발견 로그`/`나만의 대시보드`) 클릭해도 이동 X. nav-item이 정적 `<div>`에 핸들러·Link 0개. 페이지도 `/` 하나만 존재.

**요구**: 클릭 가능. 일부는 풀 페이지, 일부는 시연용 placeholder + "준비 중" 배지.

### F-2 [P0] "나만의 대시보드" 신설
종합 대시보드(W0~W6 고정) + 검색바 답변 외에 사용자가 위젯을 골라 직접 꾸미는 별도 페이지.

**범위 결정 필요**: (a) localStorage에 위젯 ID 배열만 저장(클라이언트 only) vs (b) 서버 영속

### F-3 [P0] 우측 collapsible AI 채팅 패널 + **Confirmation flow**
- 우측에 항상 떠있는 채팅 패널, 접었다 펼 수 있게 (`<` 토글)
- 멀티턴 컨텍스트 유지 (이전 대화 기억)
- **AI는 즉시 대시보드 변경 X** — 먼저 채팅창에 "이렇게 변경하려고 합니다 [요약]" 제안
- 사용자가 `[네 / 아니오 / 그 외 요청 입력]` 으로 응답
- "네" → 메인 대시보드 갱신 / "아니오"·"그 외" → 채팅으로 재제안

### F-4 [P1] W1 시장지수 — 축 라벨 부재
SVG 두 라인만, x(날짜)·y(지수 단위) 라벨 0개. KOSPI/KOSDAQ 식별은 색만으로 추론.

---

## 2. Codex 검토 (사용자 페르소나, 구조 기반)

> Codex가 라이브 사이트 직접 접속은 못 했고 컨텍스트(위젯 목록·컨셉)만으로 추측. 그래도 일관된 P0 5건 도출.

### C-1 [P0] 미구현 사이드바 메뉴 → `disabled` 상태 표기
F-1과 같은 문제. **다만 사용자는 활성화 요구, Codex는 disabled 권장.** 절충: 풀 페이지 가능한 것은 만들고, 미완은 "준비 중" disabled.

### C-2 [P0] Universe 외 질문 명시적 거절 메시지
"BTC 사도 돼?" 같은 질문에 빈 화면·엉뚱한 답변 시 신뢰 0. **현 상태 점검**: I7 라우팅 + T-I7 면책 + A9 정중 거부 헤드라인 이미 구현됨. 단 시각적 강조 부족 가능.

### C-3 [P0] LLM down 시 폴백 메시지
무한 로딩 X. **현 상태 점검**: `lib/llm/synthesize.ts` placeholder + fallback=true 이미 구현됨. ClientShell도 fallback 표시. 다만 헤드라인이 너무 작아 가시성 약할 수 있음.

### C-4 [P0] A9 면책 고지 상시 노출
면책이 작은 글씨·하단에만 있으면 시연·법적 리스크. **현 상태**: DisclaimerPanel이 본문 아래 카드. 다만 위치가 답변 화면에서만, 종합 대시보드(W0~W6)·기본 W0 발견에는 면책 없음.

### C-5 [P0] 검색바 응답 시간 인디케이터
3초 이상 걸리면 사용자 오류로 인식. **현 상태**: LoadingPanel("의도 분류 중") + a9-pulse(생성 중 점멸) 이미 구현됨. 다만 토큰 도착 전 routing 단계가 1~3초 침묵. "Gemma 4 호출 중" 더 명시적이면 좋음.

### C-6 [P1] W2 섹터 히트맵 색상 범례 부재
"-3% ~ +3%" 같은 숫자 범례 없으면 색이 의미 못함.

### C-7 [P1] W4 변동성·모멘텀 산포도 축 단위·기간
"3M annualized?" 같은 명시 필요. 현재 헤더 `50종목 · 3M`만 있고 단위 X.

### C-8 [P1] W5 전략 5축 만점 기준
각 축이 절대값인지 percentile rank인지 명시 필요. 현재 라벨만 있음.

### C-9 [P1] W6 드로우다운 벤치마크 명확화
"3M · MDD ≤ −15%" 표시는 있지만 절대값 % vs 수익률 기준 모호.

### C-10 [P1] AI 발화 시각 구분
A9 카드와 일반 위젯의 시각 차이 부족. **현 상태**: `.answer-headline`에 `border-left: 3px solid var(--brand)` 있지만 더 강조 가능.

### C-11 [P1] 데이터 기준일 노출
"2026-04-26 스냅샷" 명시. **현 상태**: 헤더 메타·footer-note에 있음. A9 본문에도 시스템 프롬프트로 의식 시킴.

### C-12 [P1] Skills 사용 태그
"이 답변에 어떤 분석이 사용됐는지" 태그(예: `[모멘텀 60D] [섹터 비교]`) A9 위에 노출. **현 상태**: widget_plan chips는 디버그 패널에만. 메인 위치로 승격 필요.

### C-13 [P1] 백테스트 출처 배지
W5에 "과거 X년 백테스트 기반" 배지. 현재 백테스트는 mock 단계.

### C-14 [P2] W0 시각적 1번 위치
이미 최상단. OK.

### C-15 [P2] 모바일/좁은 윈도우 — W2 히트맵 가독성
시연용 데스크톱 우선이라 후순위.

---

## 3. 종합 (중복 제거 + 우선순위)

| ID | 우선순위 | 카테고리 | 출처 | 한 줄 |
|----|----------|----------|------|------|
| **I-1** | P0 | 라우팅 | F-1, C-1 | 사이드바 nav 활성화 — 풀 페이지 + 미완 disabled |
| **I-2** | P0 | 신규 | F-2 | "나만의 대시보드" — localStorage 위젯 선택 |
| **I-3** | P0 | 신규 | F-3 | 우측 collapsible AI 채팅 + confirmation flow |
| **I-4** | P0 | UX | C-2 | universe 외 거절 시각 강조 (이미 로직 OK, 톤만) |
| **I-5** | P0 | UX | C-4 | 면책 노출 위치·크기 (종합 대시보드에도) |
| **I-6** | P0 | UX | C-5 | 로딩 인디케이터 — "Gemma 4 호출 중" 명시 |
| **I-7** | P1 | 시각화 | F-4, C-6, C-7, C-8, C-9 | W1·W2·W4·W5·W6 축·범례·단위 라벨 |
| **I-8** | P1 | UX | C-10 | A9 카드 시각 강조 (AI 발화임을 더 분명히) |
| **I-9** | P1 | UX | C-12 | Skills/위젯 plan 태그 메인 노출 |
| **I-10** | P1 | UX | C-3 | LLM down placeholder 헤드라인 강조 |
| **I-11** | P2 | 후순위 | C-13, C-14, C-15 | 백테스트 배지·모바일 |

---

## 4. 사용자 결정 필요 (3건)

### Q1. F-2 "나만의 대시보드" 영속 범위
- **(a) 클라이언트 localStorage**: 위젯 ID 배열·순서·옵션 보존, 탭 닫아도 유지, 다른 기기 sync X. 코스트 0.
- **(b) 서버 DB**: SQLite/Postgres 추가 인프라, 다중 기기 sync.
- **추천**: 시연용 (a). 심사자 본인 기기에서만 시연되면 충분.

### Q2. F-3 채팅 컨텍스트 보존
- **(a) 메모리 only**: 탭 새로고침 시 초기화. 개인정보·민감 발화 자동 정리.
- **(b) localStorage 누적**: 재방문 시에도 이전 대화 유지.
- **추천**: 시연용 (a).

### Q3. F-3 채팅의 "변경 적용"이 어디로 가는가
검색바 답변(왼쪽)과 채팅 답변(오른쪽 채팅창)이 둘 다 메인 위젯 영역을 갱신하는가, 분리되는가?
- **(a) 통합**: 채팅 confirmation 후 메인 영역(W0~W6 자리)이 답변 위젯들로 전환. 검색바와 동일 영역.
- **(b) 분리**: 검색바는 한 번에 답변, 채팅은 별도 미니 답변(채팅창 안에서만).
- **추천**: (a) — 단일 시선 흐름, 사용자가 채팅으로 점진 다듬기.

---

## 5. 구현 진행 상태

**Round 1 — P0 시연 핵심 ✅ 완료 (2026-04-27, #20.9)**
1. ✅ I-1 사이드바 라우팅 — `app/sidebar.tsx` + Link + 5 페이지(`/my` `/watchlist` 풀 페이지 / `/explore` `/strategies` `/findings` placeholder)
2. ✅ I-3 채팅 패널 + confirmation flow — `app/chat-panel.tsx` + `app/api/chat/route.ts` + `<<<PROPOSAL>>>` 마커 + `[네/아니오]` 버튼 → onConfirm 시 검색바 흐름 동일 호출
3. ✅ I-2 나만의 대시보드 (`/my`) — localStorage `dacon:my-dashboard:v1` 위젯 추가/제거/순서
4. ✅ I-4 universe 외 거절 — 기존 I7 로직 활용
5. ✅ I-5 면책 footer 상시 노출
6. ✅ I-6 로딩 인디케이터 — A9 카드 스타일 격상, "Gemma 4 라이브 · 의도 분류 → 도구 실행 → 본문 합성" + a9-pulse
7. ✅ I-7 일부 — W1·W2·W4·W5·W6 + A1 LinePath 축 라벨·범례·단위

**Round 2 — P1 ✅ 완료 (2026-04-27, #20.10)**
8. ✅ **I-8 A9 카드 강조** — `a9-card` 그라데이션 배경 + `a9-badge` ✦ "AI 합성" pill (브랜드 컬러) + `widget-id` 칩 톤 강화. AI 발화임을 즉시 식별.
9. ✅ **I-9 Skills/위젯 plan 태그 메인 노출** — `SkillTagBar` 컴포넌트 답변 그리드 위에 노출. `[A1 시계열 차트] [A2 기술적 지표] [W2 섹터 히트맵] ... [기간 3M] [metric RETURN]` chips. SKILL_LABEL 한국어 매핑.
10. ✅ **I-10 LLM down 강조** — PLACEHOLDER_BODY 강화 ("⚠ AI 해설을 생성할 수 없습니다 — Ollama 미가동" + 안내 3줄). `a9-card-fallback` 호박색 보더 + `a9-fallback-chip` "⚠ LLM 미가동" + `a9-fallback-icon` ⚠. fallback 카드와 정상 카드 시각 차이 명확.
11. ✅ **I-7 잔여**
   - W2 토글 1W/1M/3M 기능화: `app/widgets/w2-heatmap.tsx` 신규(client component). BASE 50종목 × 3기간 fixture, useState 토글. 토글 클릭 시 정렬·tone 즉시 갱신.
   - A6 상관 매트릭스: `corr-legend` 색상→ρ 7단계(–1.0 ~ +1.0) + meta "Pearson ρ · 일간 수익률 기준".
   - A7 산포도: padX/Y → padL/R/T/B로 정밀 분리, x tick (variability 0~max%) + y tick (모멘텀 ±max%) + zero-momentum 가이드 + axis-name "변동성 (annualized σ) →" / "↑ 모멘텀 (구간 수익률)".
   - A8 백테스트: bt-head 컬럼 헤더 + 샤프 가시화 막대 (bt-bar pos/neg) + meta "1Y · r_f=0% · 거래비용=0%". `.bt-list` overflow-x:auto + `.bt-row` min-width:380px (Codex MAJOR 1건 수정).

**Codex 검토 (Round 2)**: 1 MAJOR — A8 narrow viewport(`.bt-row` 4×60px 컬럼 collapse). overflow-x:auto + min-width 추가 패치.

**검증**: 422/422 tests pass · `pnpm build` 성공 · 9 라우트 200 · /api/health ollama=up · /api/answer/stream SSE 정상.

**Round 3 — Codex 2차 검토 + 라이브 페르소나** (다음 단계)
- 사용자가 https://bamtol.dev 직접 사용 → 새 P0/P1 발굴
- Codex 라이브 페르소나 재검토
- 그 다음 #21 PDF 또는 #22 Skills .zip 묶음

---

## 6. Round 1 검증 결과 (2026-04-27)

- 9개 라우트 모두 200 OK (`/`, `/my`, `/watchlist`, `/explore`, `/strategies`, `/findings`, `/api/answer`, `/api/answer/stream`, `/api/chat`, `/api/health`)
- 422/422 tests pass (회귀 0)
- bamtol.dev `/api/chat` 라이브: "반도체 톱 알려줘" → proposal `{question:"반도체 섹터 수익률 상위 5종목", summary:"반도체 섹터 랭킹 위젯 추가"}` 정확 생성
- 미구현 nav는 풀 페이지 placeholder + 검색바 자연어 안내 + "← 종합 대시보드" CTA로 죽음 화면 X
