# ADR-006 — Koyfin × AI 코파일럿 (종목 중심 + AI 차트 조작)

- **상태**: Accepted
- **일자**: 2026-04-27
- **관련 문서**: `CONCEPT.md`, `WIDGETS.md`, `ROUTING.md`, `DESIGN.md`, `개선사항.md`, `mockups/`
- **Supersedes**: `ADR-001`

## 컨텍스트

ADR-001은 "종합 대시보드 + 자연어 질문 → AI가 답변 위젯 그리드 재조립" 구조를 채택했다. Round 1·2 시연 (2026-04-27) 직후 사용자는 다음을 명확히 했다:

1. 상단 검색창은 **종목 검색**(자연어 X)이어야 한다. 자동완성·키보드 nav 필수.
2. 종목 상세 화면이 핵심 — **차트 중심**, 시간프레임/보조지표 토글, 거래량 pane.
3. 우측 AI 대화는 **현재 종목 컨텍스트 멀티턴**: "RSI 추가해줘"가 차트에 반영되고, 기사·텍스트 첨부를 종목과 결합해 분석.
4. 사이드바에 **종목 탐색** 메뉴가 명시적으로 있어야 한다.

요지: 사용자는 Koyfin/TradingView 같은 표준 주식 앱 UX를 기대했고, AI 차별점은 "차트 조작 + 자료 결합 분석"에서 표현되어야 한다.

## 결정

**구조 ⑤ "Koyfin × AI 코파일럿"** 채택.

- **첫 진입(`/`)**: `/market` 시장 개요. hero 섹션에 "오늘 가장 핫한 종목" 안내 카드(예: 한미반도체 +5.2%, universe 톱 — 보러가기 →)로 종목 상세 진입을 유도.
- **종목 상세(`/stock/[code]`)**: lightweight-charts 캔들 65% + 우측 AI 채팅 35% + 하단 위젯 슬롯.
- **차트**: 시간프레임 토글(1m/5m/15m/30m/1h/1D/1W/1MO/1Y), 보조지표 토글(MA20/MA60/RSI/MACD/STOCH/BBAND), 거래량 pane.
- **AI 채팅(상시 펼침)**: 현재 종목 컨텍스트 자동 주입, `<<<ACTION>>>` 마커 + Zod 검증된 액션(`chart_action`/`widget_append`/`analysis_request`/`no_action`) → confirmation flow → 차트 dispatch.
- **자료 첨부**: 텍스트 paste + URL fetch (PDF는 P2). 면책 트리거 T-Material 자동 부착.
- **사이드바**: 종목 탐색 / 워치리스트 / 시장 개요 / 전략 비교 / 발견 로그 / 나만의 대시보드.
- **데이터**: StockNote DB 실 데이터 ETL Phase 0 — 5M/30M/1H/1D/1W/1MO × 50종목 × 1년치. 분봉 1M historical은 KIS `inquire-time-dailychartprice` (FHKST03010230)에서 1M만 직접 지원하므로 5M/30M/1H는 1M에서 resample.

## 근거

- **사용자 직관 합치**: 심사위원도 "주식 앱"으로 인지 → 검증 부담 감소.
- **AI 차별점 더 선명**: "AI 코파일럿이 차트를 조작" 단일 demo cut이 임팩트 큼. 답변 그리드 재조립은 추상적이라 한 번에 와닿지 않음.
- **데이터 정합**: 분봉 fixture/resample 정책이 명확. KIS endpoint 스펙 검증 완료.
- **기존 자산 90% 재활용**: metric 13종, A9 SSE 인프라, 면책 트리거 16종, DESIGN.md v4 토큰, /my localStorage, 우측 채팅 골조 모두 살림. ADR-002~005도 그대로 유효.
- **데이콘 본문 정합 유지**: Skills 묶음·DESIGN을 Skills 일부로 + 일관된 분석 매핑은 그대로. "대시보드" 정체성은 `/my`·`/market`·하단 위젯 슬롯에서 유지.

## 결과

- **버림**: 자연어 검색바 메인 UX, 종합 대시보드 첫 진입 전제, ADR-001 구조 ④의 "[네] → 메인 대시보드 갱신" 단방향 가정.
- **이동**:
  - `/api/answer/stream` → `/api/stock/[code]/chat/stream` (envelope에 stock context + action 추가).
  - W0~W6 → `/my` 1순위 + `/market` 보조.
  - 라우팅 의도 분류기(I1~I7) → 채팅 액션 분류기(chart/widget/analysis/material) 4종으로 재매핑.
  - A1~A8 답변 위젯 → 종목 페이지 하단 슬롯 widget_append 카탈로그.
- **신규**:
  - `/stock/[code]` 페이지 (Phase 1 scaffold → Phase 2 lightweight-charts → Phase 3 indicator toggle → Phase 4 action dispatch → Phase 5 material attach).
  - `INDICATOR_REGISTRY` 6종 + `WIDGET_CATALOG` 8종 allowlist (LLM hallucination 방어).
  - StockNote DB 실 데이터 ETL Phase 0 (백그라운드).
- **Skills .zip 재구성**: WIDGETS.md A1~A8을 widget_append 카탈로그 형태로 재정리. ROUTING.md는 채팅 액션 분류기 스펙으로 재작성.

## 검토한 대안

| 대안 | 폐기 사유 |
|---|---|
| 하이브리드: 종합 대시보드를 `/market`으로 살리되 메인 진입 그대로 | ADR 메시지 흐려짐. 심사위원 첫인상도 모호. |
| 롤백 + 새 프로젝트 | 시간 낭비. 기존 422 tests 인프라 손실. |
| `/explore`/`/stock/{디폴트}`/`/my`를 첫 진입으로 | `/market`이 시장 시점 점검(W0/W1/W2)을 자연스럽게 노출 + hero 카드로 종목 진입까지 1클릭. |

## 위험 신호 + 완화책

### R1. lightweight-charts SSR/hydration crash
- 모든 chart 코드 → client component 격리. `next/dynamic({ ssr: false })`.
- ResizeObserver + empty-state fallback. 첫 렌더 컨테이너 사이즈 0이어도 깨지지 않게.
- 공유 layout/sidebar에 chart import 금지. `/stock/[code]`에서만.

### R2. LLM hallucinated action ID
- Zod 스키마 + `INDICATOR_REGISTRY`/`WIDGET_CATALOG` allowlist 강제.
- 미등록 ID는 차트 상태 변경 전에 거절 + 사용자 clarification 메시지.
- 기존 M-3 (마커 nonce + sanitize) 패턴 그대로.

### R3. 차트 ↔ 위젯 시각 불일치
- 종목 페이지 전용 density/theme contract 1개 선언 (타이포·색·간격·숫자 포맷).
- DESIGN.md v5(보충) — `/stock` 내부 구성요소 모두 동일 룰.
- 색 시맨틱(positive/negative/brand)은 lightweight-charts 컬러도 같이 토큰화.

### R4. 분봉 데이터 결손/지연
- KIS는 1M historical 1년치만 보관. 5M/30M/1H는 resample 필수.
- ETL은 백그라운드, Phase 1~3은 lib/data/synthetic.ts·합성 분봉 fallback으로 진행.
- ETL 완료 후 read 경로만 교체.

## 되돌릴 수 있는가

부분적으로. 채팅 액션 dispatch 검증이 누적 실패하면 confirmation flow를 단순 "자연어 답변만" 모드로 다운그레이드 가능. 단 차별점 점수 하락. 차트·자동완성·종목 페이지 자체는 되돌릴 이유 없음.

## 진행 시퀀스 (Phase)

`개선사항.md §4` 참조. 5 phase, 총 34~50h.

| Phase | 내용 | 예상 |
|---|---|---|
| 0 | StockNote DB ETL (백그라운드) | 1~2h kick off, 2~3h 자동 수행 |
| 1 | 종목 자동완성 + `/stock/[code]` scaffold | 6~8h |
| 2 | 일봉 캔들 + 거래량 + 시간프레임 토글 | 8~12h |
| 3 | 보조지표 토글 (사용자 직접) | 6~8h |
| 4 | 채팅 액션 → 차트 갱신 (Zod 스키마) | 8~12h |
| 5 | 자료 첨부 텍스트 + 종목 결합 분석 | 6~10h |

각 phase 완료 시점에 라이브 데모 가능한 마일스톤.
