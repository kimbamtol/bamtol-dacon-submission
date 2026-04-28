# _HANDOFF.md — 세션 인계 문서

> 최종 갱신: 2026-04-28 (5 페이지 AI 채팅 통합 + 백테스트 가격 기반 차트 GO)
> 본 문서는 세션 인계용. 새 세션의 Claude는 본 문서 + 아래 명시된 MD 파일을 먼저 읽고 작업 재개.

---

## 0. 즉시 할 일 (TL;DR) — 새 세션 진입점

### 0.0 직전 진척 (2026-04-27~28 한 세션)

- **ADR-001 superseded** + **ADR-006 "Koyfin × AI 코파일럿" 신규 발행** (`decisions/ADR-006-Koyfin-AI-코파일럿.md`)
- **Phase 0 ETL 결정·실행**:
  - KIS 스펙 확인: 5M/30M/1H 직접 historical 미지원 → **1M historical(FHKST03010230, 120/req, 1년 보관)을 fetch → pandas resample**.
  - 신규 스크립트 `apps/engine/app/data/seed_full_intervals.py` (KISProvider._request 재사용 + `inquire-time-dailychartprice` 신규 페이지네이션 + 1D/1W/1MO는 기존 daily endpoint).
  - **demo5(005930·000660·373220·035420·035720) 완료**: 1M=420,137 / 5M=86,014 / 30M=15,447 / 1H=8,827 / 1D=1,340 / 1W=290 / 1MO=70. 24분, 0 failures.
  - **rest45 백그라운드 진행 중**: `nohup python -m app.data.seed_full_intervals --target=rest45 > /tmp/dacon-etl/rest45.log 2>&1 &`. 약 4시간 예상.
- **Phase 1 완료 (자동완성 + `/stock/[code]` scaffold)**:
  - `lib/universe/search.ts` (점수 기반 매칭, 11 tests pass) + `lib/universe/search.test.ts`
  - `app/components/stock-search.tsx` (디바운스 50ms + 키보드 nav + 외부 클릭 닫기)
  - `app/stock/[code]/page.tsx` (server component, `findByCode`→notFound, Quote header)
  - `app/stock/[code]/stock-detail-client.tsx` (65/35 grid placeholder for Phase 2~4)
  - `app/explore/page.tsx` (50종목 섹터 그리드, /stock/[code] 진입)
  - `app/sidebar.tsx`: /explore 활성화 (disabled 제거)
  - `app/globals.css`: autocomplete · quote header · stock-grid · explore CSS 추가
- **Codex 1라운드 자체 패치 + 검증 통과**: `next build --webpack` (Turbopack 샌드박스 회피), `typecheck = next typegen && tsc --noEmit`, stock-search effect 정리, `<a>`→`next/link` 등. **433/433 tests · typecheck OK · lint 0 errors (1 warning: 외부 폰트, 무시 가능) · prod build OK**.

### 0.1 큰 그림 — 컨셉 피벗 확정 (사용자 결정)

기존 "종합 대시보드 + 자연어 질문 → 답변 위젯 재조립" → **"기본 주식 앱(Koyfin/TradingView) + 종목별 우측 AI 코파일럿"** 으로 풀 피벗.

**사용자 결정 4건 (개선사항.md §9)**:
- **Q1 = (a) 풀 피벗**. ADR-001 "구조4" superseded → ADR-006 "Koyfin × AI 코파일럿" 신규 발행.
- **Q2 = (b) `/market` 시장 개요가 첫 진입(`/`)**. 단 hero 섹션에 **"오늘 가장 핫한 종목" 안내 카드** (예: "오늘 한미반도체 +5.2%로 universe 톱 — 보러가기 →") 필수. /stock/[code]로 즉시 진입 가능.
- **Q3 = (a) AI 채팅 항상 펼침** (디폴트, 새 세션에서 변경 가능).
- **Q4 = (B) StockNote DB 실 데이터 ETL Phase 0**: 5M/30M/1H/1D/1W/1MO 6개 인터벌 × 50종목 × 1년치. 백그라운드로 천천히 수집.

### 0.2 Phase 0 — 데이터 ETL (rest45 백그라운드 진행 중)

**스펙 결론** (`open-trading-api/examples_llm/domestic_stock/` 검증):
- KIS가 직접 historical 지원하는 분봉은 **1M만** (`inquire-time-dailychartprice` / FHKST03010230, 120 rows/req, 1년 보관).
- 5M/30M/1H 직접 endpoint 없음 → **1M에서 pandas resample** (label="right", closed="right").
- 1D/1W/1MO는 기존 `inquire-daily-itemchartprice` (FHKST03010100) D/W/M 코드.

**ETL 스크립트**: `/home/thk0304/finance_project/주식백로그/apps/engine/app/data/seed_full_intervals.py`
- `fetch_1m_history(provider, code, start, end)` — 날짜·시간 페이지네이션 (cursor 1분 빼는 방식 + 빈 응답 시 전일로 점프).
- `resample_ohlcv(df, "5min"|"30min"|"1h")`.
- `fetch_period_ohlcv(..., period="D"|"W"|"M")` — 100/req.
- `save_prices(...)` — `stock_prices` ON CONFLICT (stock_id, timestamp, interval) UPSERT, executemany 배치.
- 옵션: `--target={demo5,rest45,all}` `--skip-1m` `--skip-daily` `--start=YYYYMMDD --end=YYYYMMDD`.

**실 적재 현황 (2026-04-28 00:08 기준)**:
| 인터벌 | DB 누적 | demo5 (5종목) 결과 | 50종목 1년치 추정 |
|---|---|---|---|
| 1M | ~500K (demo5+rest45 일부) | 420,137 | ~4.9M |
| 5M | ~100K | 86,014 | ~982K |
| 30M | ~17K | 15,447 | ~164K |
| 1H | ~10K | 8,827 | ~88K |
| 1D | ~13K | 1,340 | ~12.6K |
| 1W | ~300 | 290 | ~2.6K |
| 1MO | ~70 | 70 | ~600 |

**rest45 진행 모니터**:
```bash
tail -f /tmp/dacon-etl/rest45.log
docker exec stocknote-db psql -U stocknote -d stocknote \
  -c "SELECT COUNT(DISTINCT s.code) FROM stock_prices p JOIN stocks s ON s.id=p.stock_id WHERE p.interval='1M';"
```
PID는 `pgrep -f seed_full_intervals` 로 확인. 종목당 ~5분, 45종목 × 5min ≈ **3.75시간** 예상 (시작 23:50 → 종료 03:30 무렵).

**KIS 인증**: `key.txt` 존재. provider가 `_load_credentials_from_file()`로 읽음. 토큰 자동 발급/캐시 (24시간 만료 600초 전 재발급).

### 0.3 Phase 1~5 — 코드 (개선사항.md §4)

1. ✅ **종목 자동완성 + `/stock/[code]` 정적** — 완료 (이번 세션).
2. ⏳ **일봉 캔들 + 거래량 + 시간프레임 토글** (8~12h) — 다음 작업.
   - `pnpm add lightweight-charts` (v5).
   - `app/stock/[code]/chart-client.tsx` ("use client" + `useEffect`/`useRef` + `next/dynamic({ ssr: false })`).
   - 일/주/월/연봉 = 일봉 fixture에서 resample (이미 lib/data/synthetic.ts 있음).
   - 분봉(1m/5m/30m/1h) = StockNote DB에서 fetch (Phase 0 demo5는 이미 완료, rest45는 진행 중).
   - 데이터 라우팅: `/api/stock/[code]/ohlcv?interval=1m&from=&to=` 신규 API. NestJS apps/api 또는 web 자체 server route 중 후자가 단순.
   - ⚠ ResizeObserver + empty-state fallback. 첫 렌더 컨테이너 사이즈 0이어도 깨지지 않게.
   - TradingView 출처 표기 footer.
3. ⏳ **보조지표 토글 (사용자 직접)** (6~8h) — `INDICATOR_REGISTRY` (lib/indicators/registry.ts). 메인 오버레이(MA/BBAND) vs sub-pane(RSI/MACD/STOCH). 토글 상태 URL query 또는 localStorage.
4. ⏳ **채팅 액션 → 차트 갱신** (8~12h) — `<<<ACTION>>>` 마커, Zod/Valibot discriminated union (chart_action / widget_append / analysis_request / no_action). INDICATOR_REGISTRY allowlist + WIDGET_CATALOG 강제. confirmation flow → 차트 dispatch.
5. ⏳ **자료 첨부 텍스트 + URL fetch + 종목 결합 분석** (6~10h) — paste/URL 입력, readability, 토큰 truncation, T-Material 면책.

**남은 약 28~42h**. ETL은 백그라운드 자동 완수.

### 0.4 살릴 것 / 버릴 것

- **살림**: 50종목 universe + 메트릭 lib (`lib/metrics/*`) + A9 SSE (`lib/llm/*`) + 면책 트리거 16종 + 디자인 토큰 + 사이드바 + `/my` localStorage + 우측 채팅 골조.
- **버림**: 자연어 검색바 메인 UX, 종합 대시보드 첫 진입 전제, "[네] → 대시보드 갱신" 단방향, ADR-001 (superseded).
- **이동**: `/api/answer/stream` → `/api/stock/[code]/chat/stream` (envelope에 stock context + action 추가). W0~W6 → `/my` + `/market`. A1~A8 → widget_append 카탈로그.

### 0.5 Mockup 시각 레퍼런스

`/home/thk0304/finance_project/dacon_주식바이브코딩/mockups/`:
- `index.html` — 7페이지 인덱스
- `stock.html` ⭐ — **핵심**: 차트 65% + 채팅 35% + 하단 위젯 슬롯. chart_action / widget_append / analysis_request 모두 시연.
- `market.html` — 첫 진입(`/`) 후보. W0+W1+W2+섹터 랭킹. **"오늘의 핫 종목" hero 카드 추가 필요** (Q2 결정).
- `explore.html`, `watchlist.html`, `strategies.html`, `findings.html`, `my.html` — 사이드바 nav.
- `_shared.css` — DESIGN.md v4 토큰 + 사이드바.

### 0.6 진입 명령

```bash
cd /home/thk0304/finance_project/dacon_주식바이브코딩/web
claude --dangerously-skip-permissions
```

세션 첫 메시지 (#20.11 이어서 — Phase 2부터):
```
이전 세션 후속. _HANDOFF.md §0 → 개선사항.md → ADR-006 순서로 읽고 #20.11 Phase 2부터.
1) Phase 0 ETL rest45 진행 상황 먼저 SQL로 확인 (없으면 재기동)
2) Phase 2 일봉 캔들 + 거래량 + 시간프레임 토글 (pnpm add lightweight-charts, /stock/[code] chart-client.tsx)
3) /api/stock/[code]/ohlcv (DB→fixture fallback) + ResizeObserver + 출처 표기
권한·확인 없이. Codex 검토는 1라운드 MAJOR만, 적당히.
```

### 0.7 운영 (변경 없음)

- https://bamtol.dev 라이브 (현재는 기존 컨셉, 피벗 후 점진 교체)
- systemd `dacon-web` + `dacon-tunnel` enabled
- cron `*/5` healthcheck
- `/api/health` ollama=up 확인

**⚠ 사용자 직접 실행 (sudo, 미실행 시 SSH 로그아웃에 서비스 종료)**:
```
sudo loginctl enable-linger thk0304
```

**LLM 환경변수** (필요 시 .env.local로 오버라이드):
- `LLM_BASE` (default `http://localhost:11434/v1`)
- `LLM_MODEL` (default `gemma3:27b` — thinking 미지원, 즉시 한국어 토큰 emit)
- `LLM_MODEL_A9` (A9용 별도 모델 오버라이드, 미지정 시 LLM_MODEL fallback)
- `LLM_TIMEOUT_MS` (default classifier=10000, A9=30000)

**중요 가드** (구현 시 준수됨):
- Ollama down → "AI 해설 일시 불가" placeholder + fallback=true
- 도구 결과 raw 배열 첫 5개로 truncate (`toolSummarize.ts`)
- 인용 위젯 ID가 widget_plan에 존재해야 (citations.ts C2 검증 + `not_in_plan` 이슈)
- M-3: 마커 nonce + 사용자 입력 sanitize로 prompt-injection 방어 (`<<<USER_QUESTION_END>>>` 시도 무력화 검증)
- M-1: client abort → Ollama fetch 취소 체인 (route.ts `request.signal` + `ReadableStream.cancel()`)
- M-2: 검증 실패 시 done 이벤트의 `validation_warnings`에 `forbidden_expression` / `citation_issue` / `low_citation_rate` 부착, 클라이언트가 ValidationBanner로 노출

---

## 1. 프로젝트 정체성

- **대회**: 데이콘 월간 해커톤 "투자 데이터를 시각화하라 — Skills 기반 대시보드 설계"
- **공모 원본**: 같은 폴더의 `rule.md`, `내용.md`
- **제출물**: 기획서 PDF + Skills 묶음 (.zip — 단일 Skills.md 거부, ADR-005) + 배포 URL

## 2. 컨셉 (확정)

**구조 ④ "기본은 종합 대시보드, 질문하면 답변에 맞게 대시보드가 재조립된다"**
- 첫 진입: 고정 종합 대시보드 (7개 위젯)
- 검색바 자연어 질문 → AI 오케스트레이터(Gemma 4)가 답변 위젯 조립 → 메인 영역 즉석 재구성
- 답변도 다중 위젯 레이아웃 — **챗봇 변질 금지** (대시보드 정체성 유지)

## 3. 차별화 4축

1. **AI 오케스트레이션** — Gemma 4 (Ollama, OpenAI 호환 API, `localhost:11434/v1`) 라이브 호출
2. **하네스 엔지니어링** — Skills 묶음 (.zip), 단일 Skills.md 거부
3. **Koyfin 방식 디자인** — DESIGN.md를 Skills 묶음 일부로 (사용자 정정 2026-04-27: "Apple이 아니라 깔끔하면서 주식 정보 디자인 잘된 사이트 — Koyfin류")
4. **백테스트 엔진 결과 시각화** — 옆 프로젝트 StockNote(`/home/thk0304/finance_project/주식백로그/`) 자산 재활용

## 4. 데이터·인프라 정책 (절대 가정)

- universe: **50종목** (StockNote `apps/engine/app/data/universe.py` 동일)
- 데이터: 2026-04-26까지 KIS 일봉/분봉 OHLCV **스냅샷**. 실시간 X.
- 통화: KRW. 가격: **수정주가** (배당·분할 반영). 거래일 기준 (1W=5, 1M=22, 3M=66, 1Y=252).
- 무위험수익률 r_f = **0% 가정** (단순화 → 면책 트리거 T2)
- 거래비용 = **0% 가정**
- 배포: 사용자 전용 서버 24/7 + **bamtol.dev** 도메인 + cloudflared 터널 → 심사자 키 없이 라이브 시연
- 운영: systemd 자동기동, IP당 rate limit, 헬스체크 cron, SSE 스트리밍 UI 필수

## 5. 작성 진행 상황

### 5.1 완료
| 파일 | 상태 | 비고 |
|---|---|---|
| `CONCEPT.md` | 완료 (+ "챗봇" 금지어 정리 + Apple→Koyfin 정정) | Q1/Q2/Q3, 차별화 4축, 동작 흐름, 깔끔함+밀도 모순 해결 (Progressive Disclosure) |
| `WIDGETS.md` | 완료 (+ A4 sector / A5 findOutliers 데이터 소스 / 시나리오 표 I3 A5 / I7 R-4 면제) | 기본 7(W0~W6) + 답변 9(A1~A9) + 시나리오 5케이스 매핑 |
| `glossary.md` | 완료 (+ 변동성 30D 일간 보정 / "챗봇" 금지어 정리) | 7 카테고리 60+ 용어 + **사용 금지 용어** 표 |
| `ROUTING.md` | **Codex v4 통과 → ANALYSIS 사이클로 재정밀화 v4.x (헤더 v4 표기 유지)** | I1·I2·I4 도구 보강, period enum 통일, R-8 A9 면제, R-4 I7 면제, getStrategyRanking direction, 슬롯표 direction, §9 예시 4 tools/5 widgets, §14 검증표 코드 enum 등 다수 미세 패치 |
| `ANALYSIS.md` | **Codex v12 통과** | 13 섹션, ~620줄. 12라운드: v1(15) → v2(7) → v3(8) → v4(3) → v5(8) → v6(4) → v7(8) → v8(5) → v9(3) → v10(4) → v11(2) → v12(0) 통과. ROUTING/WIDGETS/glossary/CONCEPT/ADR-001 동반 정밀화 |
| `INSIGHT.md` | **v4 (실용 통과)** | 12 섹션, ~430줄. v1(14) → v2(8) → v3(4) → v4 (minor 표기 정합 2건 잔존, 실질 통과). A9 톤·인용·면책 T1~T11+T-I5/T-I7/T-Snapshot/T-MetricMissing/T-Tool/T-Compare5, W0 큐레이션, 정규화 패턴, V-I1~V-I14 검증 포함 |
| `VISUALIZATION.md` | **v2 (실용 통과)** | 8 섹션, ~280줄. v1(major 5) → v2(major 1, minor 1 잔존). 위젯별 차트 매핑 / 색 시맨틱 7종 / 단위 ANALYSIS 인용 / 접근성 5항(반응형·색맹·다크·모션·키보드) / 라이브러리 lightweight-charts+recharts+자체 SVG |
| `DESIGN.md` | **v4 (라이트 + 사이드바)** | v2(다크 Koyfin) → v3(Linear method 다크) → v4(라이트 우선 + 220px 좌측 사이드바, 주식백로그 인상 + Linear 디테일). §10 "AI 디자인 티" 회피 체크리스트 D1~D10 포함. Pretendard + Inter + JetBrains Mono. brand `#4F58B8` / positive `#1E9E5E` / negative `#D33A3A` |
| `mockup.html` | **완료 (Codex C안 적용)** | DESIGN.md v4 토큰 시연. 사이드바 + W0~W6. W2는 50종목 스크롤 히트맵 (10셀 노출). Codex 검토 5건 MAJOR 모두 반영 (W0 헤드라인 위계 / 50종목 W2 / W4 contrast / 사이드바 아이콘 / 스펙 모순) |
| `TDD.md` | **신규 (구현 시작)** | Skills 9번째 — Red→Green→Refactor 사이클, 적용 범위, 테스트 케이스 출처 매핑, 단일 Next.js 스택, StockNote 참조 정책. ADR-006 예고 |
| `decisions/ADR-001~005` | 완료 (ADR-001 "챗봇" 금지어 정리) | 구조4 / Gemma4 라이브 / 50종목 / 스냅샷 / Skills 묶음 |

### 5.2 작업 중 (지금 여기서 재개)
**구현 #20** — Metric + Universe 도구 + Routing + UI Phase 1~4 완료 (**356/356 tests, 30+ 파일**).

**Metric layer (13종, 129 tests)**:
- `metrics/_math.ts` — mean / sampleStdev (Bessel n−1) / dailyReturns / ema / smaSeries / median / mad / quartiles (R method 7) / pearson (zero-var → NaN)
- 성과: `return.ts` / `momentum.ts` / `cagr.ts` / `win_rate.ts`
- 리스크: `vol.ts` / `sharpe.ts` / `mdd.ts`
- 기술적: `ma.ts` / `rsi.ts` (Wilder) / `macd.ts` / `stoch.ts` (OHLC) / `bbands.ts` (population stdev)
- 기술적 5종 + MOMENTUM 모두 **커스텀 파라미터** 지원

**Universe 도구 (4종, +42 tests)**:
- `tools/correlation.ts` — `getCorrelation` (Pearson 행렬, V5 대각선 1±1e−6 assert, zero-var ticker NaN 처리 + warnings)
- `tools/outliers.ts` — `findOutliers` (zscore 기본 2.0 / mad 2.5 with 1.4826 scale / iqr 1.5 Tukey, scope universe·portfolio·sector, n<5 + dispersion=0 안전값)
- `tools/sectorAggregate.ts` — `getSectorAggregate` (동일 가중, ≥50% 결측 → sectors에서 omit + 별도 warnings, V6 보장)
- `tools/sectorHeatmap.ts` — `getSectorHeatmap` (시각화 전용, 섹터·컴포넌트 모두 수익률 DESC 정렬)

**Codex 검토 사이클 (2026-04-27)**:
- 라운드 1 (metric): MAJOR 1건(CAGR off-by-one) 수정. MINOR 2건 보류.
- 라운드 2 (universe): MAJOR 3건 모두 수정 — `pearson` zero-var → NaN, correlation 대각선 hardcode 제거 + V5 assert, sectorAggregate omit으로 V6 보장. MINOR 3건 보류.

**동반 갱신**: ANALYSIS.md §3.3 CAGR / §3.1 BBAND 컨벤션 명시.

**Routing layer (7 모듈, 6 test 파일, +160 tests, 누적 331)**:
- `types.ts` — Intent/Slots/ToolCall/RoutingResult 타입 (ROUTING §9 출력 스키마)
- `universe.ts` — 50종목 마스터 (StockNote 차용 + 섹터 분류 12종 + 별칭) + `findTickers/findSectors/findRejectedTickerCodes/getTickerMetadata`
- `keywordFallback.ts` — ROUTING §4 키워드 사전 + 정중 변형 정규식(`/사도\s*(?:되|돼|됩|된|됨)/` 등) + 우선순위 §2.1
- `slotExtractor.ts` — period/metric/direction/topN/strategies 추출 + §5.3 의도별 기본값 + §5.2 cardinality + R-6 universe gating (intent 무관)
- `toolPlan.ts` — §7 의도→도구·위젯 DAG + R-1~R-8 검증 + §10 면책 트리거. I3 topN(§14 V-R10) / I3 ticker 멘션 분기
- `llmClassifier.ts` — Ollama OpenAI 호환 fetch (10s timeout, JSON 엄격 파싱, confidence ≥0.6, prompt-injection 방어)
- `router.ts` — 파이프라인 오케스트레이터 + LLM 보수성 안전망(I7/I5 키워드 escalate) + `toLogLine` §13 + DAG 사이클 가시화

**Codex 검토 사이클 (routing, 2026-04-27)**: v1 → v2 → v3 → v4(GO).
- v1: MAJOR 10건 — R-6 적용범위·BLOCK_A9·우선순위·I5 정중 변형·parseLlmJson 엄격·I3 topN plan·groupByDepth 사이클
- v2: 신규 MAJOR 3건 — LLM 보수성 우회·R-6 I2/I3 누락·I3 ticker A1
- v3: 신규 MAJOR 1건 (M-4) — LLM=I5 + 키워드 I7 escalate 누락
- v4: **GO 마감**, 잔여 critical/major 0

**동반 갱신**: ROUTING.md §4.1 I3 키워드에 `톱`/`상위`/`top` 추가 (V-R10 폴백 정합).

**UI Phase 1 — 디자인 토큰 + 종합 대시보드 정적 (mockup → React)**:
- `app/globals.css` — DESIGN.md v4 토큰 + 클래스 mockup에서 그대로 이식
- `app/layout.tsx` — Inter + Pretendard + JetBrains Mono CDN, lang=ko
- `app/page.tsx` — Sidebar + DefaultDashboard (W0~W6) server component
- 페이지 200 OK, W0~W6 모두 렌더 검증

**UI Phase 2 — 검색바 → /api/answer → RoutingResult 시각화**:
- `app/api/answer/route.ts` — POST handler (질문 검증 + route() 호출 + §13 로그)
- `app/client-shell.tsx` — 종합/loading/answer/error 4-state 토글, ESC 단축키, 초기화 버튼
- `app/answer-dashboard.tsx` — A9 헤드라인 + 슬롯 + DAG + 위젯 plan + 면책 + 안내 카드들

**UI Phase 3 — OHLCV fixture + 도구 실행**:
- `lib/data/synthetic.ts` — mulberry32 PRNG + Box-Muller 정규근사. 50종목 252거래일 합성. 섹터별 drift·sigma 차별화. 시드 고정 → 결정적 (8 tests)
- `lib/data/snapshot.ts` — server-side 캐시. period 슬라이싱 헬퍼 (9 tests)
- `lib/orchestrator/execute.ts` — 10개 도구 디스패처 (calcIndicator는 13 metric 분기, runBacktest·getStrategyRanking은 mock) (8 e2e tests)
- `lib/routing/types.ts` — `AnswerResponse` (RoutingResult + tool_results + timings) 추가
- `app/api/answer/route.ts` — executeTools 호출 → 결과 첨부

**UI Phase 4 — A1~A8 답변 위젯 + W1·W2·W5 재사용 + grid 레이아웃**:
- `app/answer-widgets.tsx` — 11개 위젯 컴포넌트 + WidgetRenderer 디스패처
  - A1 시계열 / A2 기술적 (RSI 톤·MACD cross·STOCH·MA·BBAND) / A3 리스크 / A4 비교 (sector grid 또는 stock×metric 표) / A5 순위 (outliers·strategy·sectorAggregate 분기) / A6 상관관계 N×N 히트맵 / A7 변동성·모멘텀 산포도 (universe 50 + ticker 강조) / A8 백테스트 mock 리스트
  - W1 답변용 dual line / W2 sector grid / W5 5축 레이더
- `app/answer-dashboard.tsx` — answer-grid (1/2/3/4 위젯 자동 layout) + 디버그 패널 (slots/DAG/widget_plan/raw JSON 모두 collapsed)
- `app/globals.css` — 새 위젯용 CSS ~250줄 추가

**검증**:
- 4개 시나리오 위젯 매핑 정상 — I1: A1·A2·A3·A7 / I3: W1·W2·A5 / I6 stock: A4·A1 / I2: A5·A8·W5 (모두 +A9)
- LLM 미가동 시 keyword fallback으로 자동 진입 — duration 1~19ms

**UI Phase 5 (#20.7) — A9 SSE 합성**:
- `lib/llm/disclaimers.ts` — INSIGHT.md §3 16개 트리거 + `computeInsightTriggers(result, tool_results)` (intent별 강제 + 동적 검사: SHARPE→T2, RSI→T-Snapshot, rejected→T9/T10, items error→T-Tool/T5/T-MetricMissing, outliers=[]→T6) + §3.3 우선순위 정렬 + §3.4 토글 분리
- `lib/llm/forbiddenPatterns.ts` — INSIGHT §2.2 정규식 8건 (단정형 권유·미래·부사·추천 명사)
- `lib/llm/citations.ts` — `[A1]` 추출 + C2/A9 자기 인용/도구 ID/잘못된 형식 검증
- `lib/llm/toolSummarize.ts` — raw 배열 5개 truncate, OHLCV bars 첫·끝, matrix dim+mean_abs_corr, 부동소수 4자리
- `lib/llm/promptBuilder.ts` — INSIGHT §8.1 시스템 프롬프트 + nonce 마커 (M-3 방어) + 페이로드 sanitize
- `lib/llm/streamChat.ts` — Ollama OpenAI 호환 SSE async iterator, `parseSseBlock` (split-chunk 안전), abort signal 체인
- `lib/llm/synthesize.ts` — meta/token/done/error 이벤트 emit, 검증 결과 done에 부착, Ollama down 시 placeholder fallback
- `app/api/answer/stream/route.ts` — Next.js 16 ReadableStream + Response, `request.signal` → AbortController → fetch 체인
- `app/client-shell.tsx` (수정) — fetch streaming 수신, SSE 블록 파서, A9State 누적 렌더
- `app/answer-dashboard.tsx` (수정) — A9Panel (스트리밍 펄스 + headline split + citation chip), DisclaimerPanel (§3.4 토글), ValidationBanner, A9DebugPanel
- `app/globals.css` — `.a9-pulse` `.citation-chip.ok/.warn` `.disclaimer-toggle`

**Codex MAJOR review (1라운드)**:
- M-1 abort signal 체인 누락 → patched (route.ts AbortController + ReadableStream.cancel)
- M-2 토큰 검증 전 스트리밍 → patched (라이브 SSE 차별화 정책 유지, done에 validation_warnings + ValidationBanner 노출)
- M-3 마커 탈출 → patched (nonce + sanitizeForMarker, prompt-injection 시도 라이브 검증)

**라이브 시연 검증**: gemma3:27b로 "삼성전자 어때?" → 11초 합성, headline "삼성전자, 3개월간 RSI 44.12, MDD -9.61% 기록", citations [A1,A2,A3,A7], triggers [T-Snapshot, T2] 자동 부착, forbidden 0건. prompt-injection 시도(`<<<USER_QUESTION_END>>>`) 무력화 확인.

**테스트 추가**: 7파일 +66 tests (disclaimers / forbiddenPatterns / citations / streamChat / promptBuilder / toolSummarize / synthesize). 누적 422/422.

**다음 (#20.8)**: bamtol.dev 배포 + cloudflared + systemd. 도메인은 사용자 자체 서버.

### 5.3 남은 일 (의존 순서)
1. ~~ANALYSIS / INSIGHT / VISUALIZATION / DESIGN~~ (완료)
2. **구현** — TDD 진행 중 (web/)
   - ✅ scaffold (Next.js 16.2 + TS + Tailwind v4 + Vitest)
   - ✅ metrics: `_math` / `RETURN` / `VOL` / `SHARPE` / `MDD` (63 tests)
   - ⏳ metrics: `MOMENTUM_60D` / `CAGR` / `RSI` / `MACD` / `STOCH` / `BBAND` / `MA20` / `MA60` / `WIN_RATE`
   - ⏳ universe 도구: `findOutliers` / `sectorAggregate` / `correlation` / `getSectorHeatmap`
   - ⏳ 라우팅: 의도 분류 + tool 선택 (ROUTING §5·§7)
   - ⏳ UI: W0~W6 (mockup → 컴포넌트화) + A1~A9
   - ⏳ Gemma 4 호출 + SSE 스트리밍
   - ⏳ 배포 (bamtol.dev + cloudflared + systemd)
3. **PDF** (후반 (c)+(d) 하이브리드) — 구현 결과 + 스크린샷 기반
4. **Skills .zip** — 9 Skills + 5 ADR 묶기 (ADR-005, 마지막 단계)

## 6. 작업 방법론 (반드시 준수)

### 6.1 Codex 검사 사이클
1. Claude가 v1 작성 (Write 도구)
2. `codex:codex-rescue` subagent에 본문 요약 + 검사 포인트 전달
3. 지적사항을 v2로 정밀 패치 (Edit 도구)
4. 재검사 → v3 → ... → 통과 판정
5. ROUTING.md 사례: v1(11건 지적) → v2(8건) → v3(2건) → v4(통과)

### 6.2 하네스 분량 통제 (Codex 권고)
> "메타 문서가 제품을 잡아먹기 시작하면 진다"
- 풀 하네스(StockNote 수준 manifests·schemas·known-failures) **금지**
- 미니멀: Skills 6종 + glossary + ADR 3~5개
- 구현 분기점에서만 `routing-rationale` / `widget-contract` / `demo-limitations` 추가
- 1회성 시연 프로젝트에 known-failures 억지로 채우면 **가짜 냄새**

### 6.3 사용자 행동 원칙 (관찰됨)
- **콘텐츠가 디자인보다 먼저** — 디자인 레퍼런스부터 들이밀지 말 것
- **"대시보드"를 챗봇으로 변질시키지 말 것** — 답변도 반드시 다중 위젯
- **자체 인프라 적극 활용** — bamtol.dev 24/7 서버 → "키 없어 시연 불가" 보수적 가정 금지
- 모순 발견 시 직설적 톤으로 짚음. **형식 반영 vs 실질 일관성** 명확히 구분
- 영어 ID/약어 OK, 본문은 한국어
- 짧고 단호한 응답 선호

## 7. 파일 위치

```
/home/thk0304/finance_project/dacon_주식바이브코딩/
├── _HANDOFF.md            ← 이 문서
├── CONCEPT.md
├── WIDGETS.md
├── glossary.md
├── ROUTING.md             (Codex v4 통과)
├── ANALYSIS.md            (v1, 검사 대기)
├── decisions/
│   ├── ADR-001-구조4-AI-재조립-대시보드.md
│   ├── ADR-002-Gemma4-라이브-호출.md
│   ├── ADR-003-50종목-universe-한정.md
│   ├── ADR-004-데이터-스냅샷-정책.md
│   └── ADR-005-Skills-묶음-zip-제출.md
├── rule.md                (공모전 원본)
└── 내용.md                (공모전 원본)
```

옆 프로젝트(자산 재활용 후보):
- StockNote: `/home/thk0304/finance_project/주식백로그/` (NestJS + FastAPI + Next.js + Ollama)

빈 래퍼 정리 (선택):
- `rmdir /home/thk0304/금융권플젝` — 이전 세션 cwd. 비어있으면 삭제 가능.

## 8. ANALYSIS.md Codex 검사 — 검사 포인트 (Codex 본인이 미리 알려준 13개)

ANALYSIS.md v1은 다음 13개 항목을 다루도록 설계됨. 모두 반영 시도했으나 검증 필요.

1. entity별 metric 적용 범위 (stock/strategy/sector) → §5 매트릭스
2. sector 평균 집계 정의 (산식·가중·universe 기준) → §7 (동일 가중, 50종목 한정)
3. 도구 입출력 계약 (calcIndicator/getSectorAggregate/getSectorHeatmap/getCorrelation/findOutliers) → §8
4. period 파라미터형 metric 확정 목록 (4개: SHARPE/MDD/RETURN/VOL) → §3.2·§3.3 (ROUTING.md v4와 일치 필수)
5. metric 단위/스케일 (%, 무차원, 가격, 음수 표기) → §4
6. intent별 기본값 → ROUTING.md §5.3 cross-ref
7. compare_type별 허용 metric 매트릭스 → §6
8. R-6 재분류·부분 무시 절차 → ROUTING.md §8 cross-ref
9. universe 외 면책 조건 → §11 트리거 + INSIGHT.md 위임
10. sector compare 면책 조건 → §11 T3
11. findOutliers 적용 대상·입력 단위 (scope=universe/portfolio/sector) → §8.4
12. 위젯 A4/A5/A9 ↔ intent 매핑 → ROUTING.md §7 cross-ref
13. 결측·데이터 부족 처리 → §10 (5케이스 + 응답 차단 5규칙)

### 8.1 Codex에 강하게 검토 요청할 영역

- **표준 공식 정확성**: RSI Wilder smoothing / MACD 12-26-9 EMA / STOCH 14-3-3 / SHARPE 연환산 252 / MDD rolling max
- **r_f=0% 가정**: 한국 단기금리 ~3% 무시 → SHARPE 과대평가. 약점 지적 가능?
- **sector 동일 가중 vs 시총 가중**: 50종목 한정 근거. 더 나은 대안?
- **W5 정규화**: min-max within pool은 풀 크기 의존. percentile rank / z-score 대안?
- **결측 5거래일 forward-fill**: 한국 거래정지·관리종목 패턴 고려?
- **findOutliers z-score 2.0**: 50종목 작은 표본. MAD / IQR 대안?
- **ROUTING.md v4와 정합성**: metric 13종 (SHARPE/MDD/RETURN/VOL은 period 파라미터)·도구 분리(getSectorHeatmap=시각화 / getSectorAggregate=metric 계산)·compare_type 처리

## 9. 직전 세션 인프라 정리 결과

이전 세션에서 다음을 완료:
- 워크스페이스 rename: `/home/thk0304/금융권플젝/` → `/home/thk0304/finance_project/`
- 한글 경로 reference 0건 (settings.local.json·loop.sh·venv 바이너리·activate 스크립트·tasks/agent-01-engine.md·memory 파일 모두 sed 치환)
- venv 작동 검증: uvicorn 0.46.0 · fastapi 0.136.1 OK
- 작업물 보존: dacon 폴더 7개 파일 + decisions/ 5개 ADR 모두 살아있음

이전 세션 Bash가 cwd 사라짐으로 막혀 종료됨. 새 세션은 정상 cwd `/home/thk0304/finance_project/주식백로그/`(또는 `dacon_주식바이브코딩`)에서 시작.

## 10. Codex 환경

- 인증: `~/.codex/auth.json` — `blogsrub034@gmail.com`, ChatGPT **Plus** 구독 (2026-05-24까지)
- API 키 별도 X (구독 사용량 활용 → 추가 비용 없음)
- subagent: `codex:codex-rescue` (foreground 호출 권장 — 검사 결과 즉시 받아 패치 사이클)
- 모델: 기본 (필요 시 spark)
- 0.124.0의 한글 경로 헤더 버그는 영문 cwd로 회피됨

## 11. 메모리 시스템

이전 세션의 메모리 파일들 (`~/.claude/projects/-home-thk0304------/memory/`):
- `dacon_hackathon.md` — 컨셉·차별화·인프라·데이터 정책 (2026-04-26 finance_project 경로로 갱신됨)
- `feedback_planning_order.md` — 콘텐츠 우선 원칙
- `user_infra.md` — 자체 서버 + bamtol.dev + 24/7 Ollama
- `MEMORY.md` — 인덱스

새 세션 슬러그가 다르면 자동으로 새로 생성됨. 기존 메모리는 위 경로 그대로. 필요 시 새 슬러그로 복사.

---

## 12. 새 세션 시작 첫 메시지 템플릿 (사용자가 사용)

**자율 진행 모드 (권한 프롬프트 없이)**:
```bash
cd /home/thk0304/finance_project/dacon_주식바이브코딩/web
claude --dangerously-skip-permissions
```

세션 내 첫 입력:
```
이 세션은 이전 세션의 후속이야. /home/thk0304/finance_project/dacon_주식바이브코딩/_HANDOFF.md 를 먼저 읽고 §0 즉시 할 일 그대로 진행해줘. #20.7 A9 SSE 합성부터. 권한·확인 없이 알아서 진행. Codex 검토는 1라운드 MAJOR만, 적당히.
```

**일반 모드** (권한 프롬프트 있음):
```
이 세션은 이전 세션의 후속이야. /home/thk0304/finance_project/dacon_주식바이브코딩/_HANDOFF.md 를 먼저 읽고 §0 즉시 할 일 그대로 진행해줘. #20.7부터.
```

`--dangerously-skip-permissions` 가드: 모든 Bash·Write·Edit이 자동 승인된다. 시연용 데모이므로 의도적 사용. 외부 네트워크 호출(Ollama localhost:11434)·git push·rm 등은 평소처럼 신중히.

---

## 13. 진행 중이던 태스크 트리

```
#13 [completed] glossary.md
#14 [completed] ROUTING.md
#15 [completed] ANALYSIS.md (Codex v12 통과, 12라운드)
#16 [completed] INSIGHT.md (v4 실용 통과)
#17 [completed] VISUALIZATION.md (v2 실용 통과)
#18 [completed] DESIGN.md v4 (라이트 + 사이드바, Linear 디테일)
#19 [completed] ADR 5개
#19a [completed] mockup.html (Codex C안 5/5 적용)
#19b [completed] TDD.md (Skills 9번째)
#20 [in_progress] 구현 (TDD)
   #20.1 [completed] Next.js 16 + Vitest scaffold
   #20.2 [completed] metrics 5종 (RETURN/VOL/SHARPE/MDD + _math, 63 tests)
   #20.3 [completed] metrics 8종 (MOMENTUM/CAGR/WIN_RATE/MA/RSI/MACD/STOCH/BBAND, 커스텀 파라미터 + Codex 검토 통과, 누적 129 tests)
   #20.4 [completed] universe 도구 4종 (correlation/findOutliers/sectorAggregate/sectorHeatmap, Codex MAJOR 3건 수정, 누적 171 tests)
   #20.5 [completed] ROUTING 구현 + Gemma 4 호출 (7 모듈, +160 tests, Codex 4라운드 통과 GO, 누적 331)
   #20.6 [completed] UI Phase 1~4 (mockup→React / search→router / OHLCV fixture·도구실행 / A1~A8 답변위젯, 누적 356 tests)
   #20.7 [completed] A9 SSE 합성 (lib/llm/ 7모듈 + /api/answer/stream + ClientShell SSE 수신, Codex MAJOR 3건 패치, 누적 422 tests, 라이브 검증)
   #20.8 [completed] 배포 (next start :3002 + cloudflared 터널 systemd 등록 + IP rate limit + /api/health + cron 헬스체크 + bamtol.dev 라이브 검증)
   #20.9  [completed] 사용자 피드백 Round 1 (사이드바 5 nav 활성화 + /my 나만의 대시보드 + 우측 채팅 패널 confirmation flow + W1·W2·W4·W5·W6 + A1 차트 축 라벨)
   #20.10 [completed] 사용자 피드백 Round 2 (I-8 A9 카드 강조 + I-9 SkillTagBar 메인 노출 + I-10 LLM down 강조 + I-7 잔여 W2 토글·A6 범례·A7 tick·A8 헤더, Codex MAJOR 1건 패치)
   #20.11 [in_progress] ★ 컨셉 피벗 — Koyfin × AI 코파일럿 (개선사항.md + ADR-006)
      ADR    [completed] ADR-001 superseded + ADR-006 발행 (decisions/ADR-006-Koyfin-AI-코파일럿.md)
      Phase 0 [in_progress] ETL — demo5 완료 (420K 1M rows, 0 fail), rest45 백그라운드 진행 (PID via `pgrep -f seed_full_intervals`, ~3.75h)
      Phase 0 [completed] ETL 완료 (50종목×7인터벌, 1M=4.2M / 5M=867K / 30M=156K / 1H=89K / 1D=13.9K / 1W=2.9K / 1MO=700, 0 fail)
      Phase 1 [completed] 종목 자동완성 + /stock/[code] scaffold + Quote header
      Phase 2 [completed] 일봉 캔들 + 거래량 + 시간프레임 토글 (lightweight-charts v5)
        - lib/data/db.ts (pg pool + fetchOhlcvByCode)
        - app/api/stock/[code]/ohlcv/route.ts (DB 우선 + 1W/1MO 일봉 resample 폴백, 인트라데이는 DB 전용)
        - chart-client.tsx (createChart + addSeries(CandlestickSeries/HistogramSeries) + ResizeObserver + AbortController + 출처 태그)
        - page.tsx loadQuote — DB 1D 2봉 우선 → fixture 폴백
        - Codex 1라운드 GO (4 영역 PASS, ASC 정렬 spot-check 확인)
      Phase 3 [completed] 보조지표 토글 (INDICATOR_REGISTRY 6종, localStorage 영속)
        - lib/indicators/series.ts (smaPadded/emaPadded/rsiSeries/macdSeries/stochSeries/bbandsSeries — 길이=bars.length, 워밍업 null)
        - lib/indicators/registry.ts (MA20/MA60/BBAND overlay; RSI/MACD/STOCH subpane, isIndicatorId hasOwnProperty 가드)
        - chart-client.tsx syncIndicators(bars, ids) — series 일괄 제거 + removePane 역순 + 재마운트, 토글 상태 localStorage("stock-indicators")
        - 16 tests 추가 (series 10 + registry 6), 누적 454 pass
        - Codex 1라운드 GO-WITH-CAVEAT — MACD 워밍업 off-by-one(slow+sig → slow+sig-1) 패치 + 회귀 테스트 추가
      Phase 4 [completed] 채팅 액션 → 차트 갱신 (수동 type guard, action envelope, confirmation flow)
        - lib/actions/schema.ts (parseAction + INDICATOR_REGISTRY/TIMEFRAMES allowlist + nonce 검증, 19 tests)
        - lib/actions/stockChatPrompt.ts (system prompt + action envelope guide + sanitize)
        - lib/llm/streamChatMessages.ts (멀티턴 SSE)
        - app/api/stock/[code]/chat/stream/route.ts (SSE meta/token/done/error, 서버측 parseAction)
        - app/stock/[code]/chat-panel.tsx (멀티턴 UI + confirmation card + 클라이언트 nonce 재검증)
        - app/stock/[code]/chart-client.tsx (controlled — interval/activeIds props)
        - app/stock/[code]/stock-detail-client.tsx (state holder + dispatchAction)
        - SSE 라이브 검증: "RSI 추가" / "BBAND 추가" → ACTION envelope → confirm → 차트 dispatch (8~11s)
        - Codex 2라운드 BLOCKER 3건 모두 패치 (클라 nonce 검증 / history per-msg cap 1500자 / 부분 마커 누설 차단)
      차트 통일 [completed] 사용자 피드백 — 시장 지수도 lightweight-charts, ⤢ 확대 모달
        - app/components/charts/line-chart.tsx (LineChart 재사용 컴포넌트, autoSize + ResizeObserver)
        - app/components/charts/expandable-chart.tsx (⤢ 버튼 + fixed inset 4vh 모달, ESC/배경 클릭)
        - app/widgets/market-index-lwc.tsx (W1 fetch /api/market/index → 누적 % LineChart × 2)
        - app/api/market/index/route.ts (KOSPI/KOSDAQ 시계열 + 누적 등락률)
        - W1MarketIndex(default) + W1MarketIndexChart(answer) + A1TimeSeries 모두 lightweight-charts로 교체, SVG LinePath/DualLine 제거
        - 위젯 차트 minHeight 220px (모달 내 86vh-120px)
      Phase 5 [completed] 자료 첨부 (텍스트/URL) + 종목 결합 분석
        - lib/material/readability.ts (HTML strip · entity decode · headTailTruncate 1500+500 · normalizePaste/normalizeHtml, 12 tests)
        - app/api/material/fetch/route.ts (POST URL fetch — https only, max 5MB, 8s timeout, content-type 검증, manual redirect 3hop별 재검증)
          - SSRF 2중 방어: 1차 guardHost(hostname pattern + 초기 dnsLookup IP 검사) + 2차 undici Agent connect.lookup(connect 시점 IP 재검증, DNS rebinding TOCTOU 차단)
          - IPv4: 127/8 · 10/8 · 172.16-31/12 · 192.168/16 · 169.254/16 · 0/8 · 100.64/10 CGNAT · 224+ multicast
          - IPv6: ::1, ::, fc/fd ULA, fe80::/10 link-local(상위10비트 0xfe80 마스크), ff multicast, ::ffff: mapped → IPv4 재검사
          - URL 대괄호 strip [fe80::1] → fe80::1
        - lib/actions/stockChatPrompt.ts: material 블록 + materialRules + T-Material 면책 가이드 + sanitize
        - app/api/stock/[code]/chat/stream/route.ts: sanitizeMaterial(MAX 4000자) + meta에 material 정보
        - app/stock/[code]/chat-panel.tsx: MaterialAttach 컴포넌트(paste/url 탭 + pill + "상시 첨부" 안내)
        - 라이브 round-trip: paste 기사 → "자료에 따르면 ..." 명시적 인용 + chart_action MA60 동시 emit
        - undici@7 직접 import (Next 16 + Node 24 호환), lazy init Agent
        - Codex 4라운드 패치: SSRF host pattern → DNS pre-check → connect.lookup TOCTOU 방어 → IPv6 fe80::/10 마스크
   #20.12 [completed] Round 3 라이브 페르소나 (5 페르소나 walkthrough · 11 패치 · Codex 1R BLOCKER/MAJOR 4건 패치 · GO)
      - 페르소나: P1 검색진입 / P2 차트분석가 / P3 AI코파일럿 / P4 자료결합 / P5 사이드바
      - 11 패치 (R3-01~11):
        · R3-01 `/market` 신규(오늘의 핫 종목 hero+W0+W1+W2) + `/` redirect + sidebar nav 6개 정비
        · R3-02 `/`의 자연어 검색바 폐기 (redirect로 자연 사라짐)
        · R3-03 `<GlobalHeader>` 글로벌화 (어디서든 종목 검색 + universe pill + dataDate)
        · R3-04 chart-client useEffect dep array에서 activeIds 제거 (refetch+줌리셋 회피, activeIdsRef)
        · R3-05 chat-panel history sanitize: assistant content는 m.display 우선 (마커 누설 차단)
        · R3-06 widget_append/analysis_request 안내문 stale 라벨 정리
        · R3-07 readability stripHtml/normalizePaste — `\n[ \t]+(?=\n)` 추가 (Wikipedia 빈 줄 정리)
        · R3-08 /explore 가격 fixture → DB 1D (fetchAllDailyQuotes) 우선 + 폴백
        · R3-09 sidebar mini-row Link로 /stock/[code] 진입
        · R3-10 chat-input textarea + Enter전송/Shift+Enter줄바꿈/IME isComposing
        · R3-11 setInterval 글로벌 섀도잉 → setTimeframe rename
      - Codex 1R 결과: BLOCKER 3 + MAJOR 1 → 전부 patched
        · Item1 `/page.tsx` force-dynamic + revalidate=0 + fetchCache="force-no-store" (CDN 307 캐시 차단, cache-control no-store + cf-cache-status DYNAMIC 검증)
        · Item2 chart-client activeIdsRef를 render 단계 직접 갱신 (passive effect flush 전 stale 회피)
        · Item3 chat-panel send() history filter에 `!(role===assistant && pending)` 추가 + AbortError catch에서 pending message 마감(text="" + display 끝에 "(중단됨)")
        · Item6 GlobalHeader DB query 모듈 레벨 cache(TTL 60s + inflight dedup)
      - 라이브 검증 OK: / 307 + cache-control no-store + cf-cache-status DYNAMIC, /market hero, /stock/000660 SSE chat ACTION envelope
      - 누적 486 tests pass · typecheck OK · build OK
   #20.13 [completed] Round 3 사용자 피드백 5건 후속 (R3-12~16, Codex 1R GO)
      - R3-12 W2 종목 히트맵 셀 → /stock/[code] Link
      - R3-13 W1 시장지수 — KOSPI/KOSDAQ close 값 LineChart 2개로 분리 (이전 누적 % 단일)
      - R3-14 워치리스트 동적 — localStorage + 기본 5종목 시드(005930/000660/035420/035720/042700)
        · `lib/watchlist/store.ts` (useSyncExternalStore + custom event 'watchlist:change' + useEnsureSeed)
        · `app/components/watchlist-button.tsx` (★ 토글), `app/components/watchlist-mini.tsx` (sidebar)
        · `/stock/[code]/page.tsx` 별 버튼, `/watchlist/page.tsx` server prefetch DB → client filter
      - R3-15 W0 카드 클릭 시 reasoning expand — 정적 fixture 3건에 method bullets + caveat
      - R3-16 "universe" UI 표기 → "선정 50종목" (헤더 pill / 카드 메타 / LLM 시스템 프롬프트)
      - Codex 1R: BLOCKER/MAJOR 0건 — GO
      - 누적 486 tests pass · typecheck OK · build OK · 라이브 배포 검증
   #20.14 [completed] ADR-007 Phase A — StockNote 백테스트 엔진 통합 (사전 계산)
      - decisions/ADR-007-백테스트-통합.md 신규 (옵션 D = C먼저 + A나중)
      - StockNote engine 자산: backtest engine 370 LOC + 10 preset + 21 indicator (Codex가 정정한 사실)
      - Python 배치 스크립트 신규: apps/engine/app/data/precompute_backtests.py
        · DB 50종목 × 1Y 1D 로드 → run_backtest_from_definition × 10 preset → JSON 출력
        · 30초/풀배치, 500/500 ok, 0 fail, 19.4MB JSON
        · 시드 freeze: 1×2×1 → JSON 스키마 합의
      - Dacon TS 신규:
        · lib/backtest/types.ts (Pydantic dump → TS 매핑, isOk guard)
        · lib/backtest/results.ts (server-only fs.readFileSync + 모듈 캐시 mtime 비교)
        · vitest.server-only-stub.ts + alias (server-only 우회)
        · next.config.ts outputFileTracingIncludes — results.json server bundle trace 명시
      - orchestrator 교체:
        · execRunBacktest / execGetStrategyRanking mock → 실 데이터
        · status="cached", source="stocknote_engine_precompute", generated_at 포함
      - /strategies 풀 페이지 (placeholder → 실 페이지):
        · cached 배지 + 데이터 한계 안내 disclaimer (KIS 1Y 스냅샷 비현실 가격 경고)
        · 전략 랭킹 표 (10개 × avg_sharpe/return/mdd/win_rate/alpha) — 클릭 시 preset 활성
        · preset 정의 카드 (parameters)
        · 종목별 metrics 표 25개 (sharpe DESC) — 클릭 시 detail
        · detail: equity vs Buy&Hold LineChart + 메트릭 그리드 12개 + trade 표
        · sidebar /strategies disabled 제거, badge "10"
      - W5 답변 위젯도 cached 표기 + 한국어 preset 이름 표시
      - 메트릭 단일 진실 소스 = StockNote Python/NumPy. TS metric 라이브러리는 /stock/[code] 보조지표 토글 한정.
      - Codex 1R MAJOR 3건 patched: outputFileTracing / W5 cached 표시 / 데이터 한계 안내. critical 0
      - 라이브 검증 OK: /strategies 200, "전략 톱5 보여줘" → cached 응답 (스토캐스틱 샤프 1.00, 볼린저 0.99 등)
   #20.15 [completed] 사용자 피드백 4건 — /strategies 채팅 + 거래 마커 + /market 비율 (Codex 1R GO)
      - F1 /strategies 65/35 grid + 우측 AI 채팅 ("전략 학습 코파일럿"):
        · lib/actions/strategy-schema.ts (NEW) — StrategyAction union (select_preset / select_ticker / goto_stock / no_action) + parseStrategyAction(text, nonce, allow{presetKeys, codes})
        · lib/actions/strategyChatPrompt.ts (NEW) — 시스템 프롬프트 ("전략 학습 모드", 단정적 매수·매도 권유 금지, KIS 1Y 스냅샷 한계 명시)
        · app/api/strategies/chat/stream/route.ts (NEW) — SSE meta/token/done/error, makeNonce 재사용, history pending 제외, abort 마감
        · app/strategies/chat-panel.tsx (NEW) — 종목 chat-panel 패턴 카피, dispatch는 router.push("/strategies?preset=..." 또는 /stock/[code])
        · app/strategies/page.tsx — strategies-grid (1.85fr/1fr), strategies-main + sticky strategies-chat-area
      - F2 equity 차트 BUY/SELL 마커:
        · app/strategies/charts-client.tsx — LineChart 직접 사용 폐기, 자체 createChart + createSeriesMarkers
        · BUY=belowBar arrowUp 녹색 / SELL=aboveBar arrowDown 빨강 + 텍스트 "B 100주" / "S 100주"
        · trades.date 중 equity_curve 시간축에 있는 것만 표시 (lightweight-charts 정책)
        · legend에 매수/매도 건수 표시
      - F3 /market W1·W2 비율:
        · .grid-body { grid-template-columns: 1fr 1fr } (이전 300px 1fr) — W1 KOSPI/KOSDAQ 두 차트 펼쳐질 공간 확보
        · @media max-width 1100px 1열 wrap
      - Codex Q5 권장: 헤더 라벨 "전략 학습 코파일럿" — 종목 채팅과 분리 명확
      - Codex 1R: critical 0 — GO
      - 누적 486 tests pass · typecheck OK · build OK · 라이브 검증 (/strategies 채팅 SSE 모멘텀 답변 정상)
   #20.16 [completed] 사용자 피드백 2건 — 5 페이지 AI 채팅 통합 + 백테스트 가격 기반 (Codex 1R 4건 patched, GO)
      - Phase 1: /strategies 차트 가격 기반 + sub-pane (lightweight-charts v5 paneIndex)
        · charts-client.tsx 재작성 — pane 0(가격 close) + pane 1(전략 자본 vs B&H)
        · BUY/SELL 마커 가격 위치에 매핑 + 손익률 텍스트 ("S +5.2%") + 정렬(localeCompare + side)
        · /api/stock/[code]/ohlcv?interval=1D 재사용. 실패 시 graceful (자본 subpane만)
        · chart.panes()[0|1].setHeight (v5 PaneApi)
      - Phase 2: app/components/chat/generic-chat-panel.tsx (NEW) — 4 신규 페이지 재사용
      - Phase 3a /market: market-schema (highlight_hot/recommend_stock/goto_stock/no_action) + 시장 통계 server 컨텍스트
      - Phase 3b /my: my-schema (add/remove/reorder/reset_layout/no_action) + W0~W6 allowlist + chatKey useRef로 layout 변경 시 reset 차단
      - Phase 3c /explore: explore-schema (filter_sector/clear_filter/recommend/goto/no_action) + URL ?sector= + sector tabs (전체/12 섹터)
      - Phase 3d /watchlist: watchlist-schema (add_watch/remove_watch/clear_watch/goto/no_action) + lib/watchlist/store.ts에 addWatch/clearWatch 추가
      - 모든 페이지 65/35 grid (1.85fr/1fr) + sticky 우측 채팅. 1100px 미만 1열.
      - Codex 1R: BLOCKER 2건(/my reset 루프, panes API 검증) + MAJOR 2건(BUY→SELL 정렬, sector trim) 모두 patched
      - 누적 486 tests · typecheck OK · build OK · 4개 신규 SSE 라이브 검증 (market 211 / my 152 / explore 85 / watchlist 133 tokens)
   #20.17 [completed] 가시성 강화 + chat send 버튼 wrap 수정 (Codex 자문 반영)
      - chat-send: white-space:nowrap + flex-shrink:0 + min-width:56px ([전송] 두 줄 분리 차단)
      - 토큰 contrast 강화 (Codex 권고):
        · --bg-base #FFFFFF → #FAFBFC (카드 흰색 유지로 분리감)
        · --bg-sidebar/surface-2/muted 약간 톤다운
        · --text-tertiary #8A8F98 → #6E727B (흰 배경 4.82:1 AA 통과)
        · --text-secondary #5C606A → #4A4E58 (한 단계 진하게)
        · border alpha 0.06/0.10/0.18 → 0.08/0.14/0.22
      - font-size 일괄 한 단계 ↑ (sed 안전 순서: 11→12 먼저, 10→11): 10px 0건 / 11px 64건 / 12px 106건
      - 다크 테마는 시연 위험 회피로 미도입 (Codex 권고)
      - 라이브 빌드 CSS에 토큰 + min-width 모두 반영 검증
      - 누적 486 tests · typecheck OK · build OK
   #20.18 [completed] 사용자 피드백 5건 — 마커/라벨/채팅 UX 개선 (Codex 자문 반영)
      - F1 차트 마커 텍스트 제거 (overlap 해소): charts-client.tsx — marker.text 빈값, arrowUp/arrowDown shape + 손익 색만. 상세는 거래 표.
      - F2 "Buy & Hold" 한국어 풀어쓰기: "기준선 (단순 보유)" + 툴팁 "동일 종목을 1주차에 매수하고 1년간 그대로 보유했을 때의 자본 곡선"
      - F3 채팅 글자 13px + line-height 1.55: chat-scroll/msg-body/suggest 모두 폭 확장된 폰트
      - F4 suggestions/stub 여백 정리: chat-scroll justify-content: flex-end (Slack/Discord 패턴, 메시지 적을 때 빈 공간이 위쪽으로 이동), suggestions padding/margin 줄여 input form과 인접
      - F5 채팅 width compact/wide 토글: lib/hooks/useChatWidth.ts (NEW) + GenericChatPanel + stock + strategies chat-panel 헤더에 ChatWidthToggle. body[data-chat-width="wide"] CSS로 5 페이지 grid 일제히 1fr / 0.85fr로 변경. localStorage 영속.
      - chat-input height 32→36px, chat-send 60px min-width로 확장
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증 (기준선 라벨 + chat-width-toggle 모두 반영)
   #20.19 [completed] F1' 드래그 resize + F2' 마커 hover tooltip (Codex 자문 반영)
      - F1' useChatWidth 재작성: width(px) state + pointerdown/move/up 드래그 핸들. localStorage("chat-width-px") 영속. 280~900px clamp.
        · ChatWidthControls (drag handle ⋮⋮ + 현재 width 표시 + reset). ChatWidthToggle 폐기.
        · CSS body inline `--chat-width` 변수로 5 페이지 grid 동시 영향: `grid-template-columns: minmax(0,1fr) var(--chat-width, 360px)`.
        · stock-grid 65fr/35fr → 동일 var 패턴으로 통일.
      - F2' 마커 B/S 텍스트 복원 + DOM tooltip:
        · marker text "B"/"S" + id (`trade-${idx}-${date}-${side}`) 추가
        · subscribeCrosshairMove로 hoveredInfo.objectKind === "series-marker" 감지
        · objectId로 trade lookup → 화면 상에 floating MarkerTooltip 컴포넌트 (date · 수량 · 체결가 · 손익 · 수수료/세금)
        · tooltip css: 흰 카드 + BUY=녹 / SELL=빨 left border + 그림자
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증 (chat-width-handle ⋮⋮ + marker-tooltip 모두 반영)
   #20.20 [completed] input 잘림 수정 + 분할선 드래그 (Slack/VSCode 패턴)
      - .chat-panel { min-height: 0; overflow: hidden; position: relative } + .chat-scroll { min-height: 0 }
        · sticky aside 안 컨텐츠가 viewport 초과해도 input form 항상 visible
      - ChatResizeBar (NEW): chat-panel 좌측 가장자리 absolute drag bar
        · 8px 너비, ew-resize 커서, hover/active 시 grip이 brand 색 + 풀 height로 강조
        · 헤더 안 ⋮⋮ 핸들 폐기 → 분할선 직접 드래그가 더 직관적
        · ChatWidthControls는 reset 버튼만 유지 (현재 width 표시)
      - GenericChatPanel + stock + strategies chat-panel 모두 첫 자식으로 ChatResizeBar 마운트
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증
   #20.22 [completed] 5 페이지 채팅 진단 + 환각·코드펜스·END누락 패치
      - 라이브 15 시나리오 SSE 호출·진단: 5개 BLOCKER/MAJOR 발견 (코드펜스 wrap, END 마커 누락, universe 외 코드 042640 hallucination 등)
      - lib/actions/_marker.ts (NEW) — stripFences helper. 6 schema parser에 적용 — \`\`\`json wrap 자동 제거.
      - lib/actions/_universe-list.ts (NEW) — UNIVERSE 50종목 list 빌드. 5 prompt(stock/strategy/market/explore/watchlist) 시스템 base에 inject — hallucination 차단.
      - 6 ActionGuide에 "절대 규칙" 섹션 추가 — END 마커 필수, 코드펜스 금지, 단일 JSON.
      - chat-panel·generic-chat-panel·strategies chat-panel: errorReason 분기에 marker_mismatch도 hide (LLM이 가끔 END 누락 — 본문 답변은 정상이라 사용자에게 표시 X).
      - 재테스트: ex1·ex2·w3·s1 모두 action.ok=true 회복. universe 외 코드 0건. 한미반도체=042700 정확 추천.
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증
   #20.23 [completed] 동일 컨텍스트 재추천 차단 (redundant_action)
      - 사용자 시나리오: stochastic + 034020 보고 있는데 LLM이 "전략 변경 → stochastic" 자기 자신 추천 (의미 없음)
      - 4 schema에 `redundant_action` error 추가 + AllowOpts 인자:
        · strategy: currentPresetKey/currentCode (select_preset 동일 / select_ticker 동일+동일 reject)
        · market: currentHotCode (highlight_hot 동일 reject)
        · watchlist: currentWatched (add_watch 이미 있음 / remove_watch 없음 / clear_watch 빈상태 reject)
        · explore: currentSector (filter_sector 동일 / clear_filter 빈상태 reject)
      - 4 prompt에 "[중요 — 컨텍스트 중복 금지]" 섹션 추가
      - 4 SSE route + 4 client chat-panel에서 currentXxx 주입 (defense-in-depth)
      - errorReason filter에 redundant_action도 hide (사용자에게 ⚠ 표시 X — 본문은 정상)
      - 재테스트: stochastic+034020 동일 컨텍스트에서 "강점·약점은?" → no_action emit (이전 select_preset 자기 추천 사라짐)
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증
   #20.24 [completed] Codex 전체 UX 감사 → 5 BLOCKER/MAJOR 패치
      - Codex가 5 페이지 + 종목 페이지 전수 검사 → 보고서 작성. 사용자 노출 내부 용어 / dispatch 미동작 / 마커 누설 진단.
      - P1 마커 strip 강화 — lib/actions/_marker.ts에 stripChatBody 추가 (dangling END / bare JSON 액션 객체 / 코드펜스 모두 제거). 3 chat-panel(stock·strategies·generic) 모두 stripChatBody import alias로 통합.
      - P2 widget_append dispatch 추가 — stock-detail-client에 slotCards state + applyAction 분기. 사용자 친화 라벨(SLOT_LABELS: A4=섹터 비교, A5=종목 순위, ...). chat-panel showAction에 widget_append 포함 → confirmation 카드 노출, 실행 시 슬롯에 카드 append. 시연용 데모 표기.
      - SLOT 영역 카피 변경 — "위젯 슬롯(widget_append)" / "Phase 5에서 실 활성화" 폐기 → "분석 카드" / "AI에게 분석 카드 추가를 요청해 보세요" + 빈 상태 안내문(예시 키워드 강조).
      - P3 내부 용어 일괄 정리 (sed):
        · "Phase 0 ETL" → "데이터 수집 단계"
        · "Phase 5에서 실 활성화" → "다음 업데이트 예정"
        · "ADR-007 Phase A — " → "사전 계산 결과 — "
        · "Phase B" → "후속 단계"
        · "ADR-004" → "데이터 정책"
        · "합성 fixture" / "fixture(폴백)" → "대체 산출 데이터"
        · "StockNote DB 일봉" → "일봉 시세 (DB)"
        · "localStorage 영속" → "이 브라우저에 저장"
      - 라이브 검증: /stock 슬롯 카피 + widget_append round-trip (action.ok=true) / /strategies + /market 내부 용어 0건 잔존
      - 누적 486 tests · typecheck OK · build OK
   #20.25 [completed] 사용자 재확인 — 잔존 6건 마저 정리
      - /findings placeholder: "soon"·"준비 중"·"DESIGN.md v4 · WIDGETS §1" footer 모두 제거 → "다음 업데이트 예정" + 시장 개요로 돌아가기
      - sidebar disabled 배지: "soon" → "예정", title="다음 업데이트 예정"
      - /my footer: "DESIGN.md v4 · localStorage `dacon:my-dashboard:v1`" 제거 → "이 브라우저에 저장 · 본 정보는 투자 자문이 아닙니다"
      - /my slot label: "slot {n}" → "{n}번 위치"
      - /strategies 모바일 가로 스크롤: rank-table·ticker-table에 overflow-x:auto + min-width 540/640px (좁은 화면에서 행 컬럼 유지)
      - 헤더 검색 no-result CTA: "종목 탐색에서 50종목 둘러보기 →" 링크 추가 (.stock-search-cta)
      - explore/watchlist 안내문: "/stock/[code]" → "종목 상세 페이지"
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증 (잔존 노출 0건)
   #20.21 [completed] 채팅 width+height 자유 resize + visibility 강화
      - useChatWidth → useChatSize 확장: width/height 둘 다 관리. 기본 width=360px / height=50vh.
      - sticky aside 5 페이지 height calc(100vh-32px) → var(--chat-height, 50vh).
      - ChatResizeBar(좌측 ew-resize) + ChatResizeBarBottom(하단 ns-resize) + ChatResizeCorner(좌하단 nesw-resize) 3 핸들.
      - visibility 강화: grip 색 border-default → mix(brand 35% + border-emphasis), bar width/height 8→10px, grip 길이 60→80px, hover 시 brand로 진해짐 + 풀 size.
      - 헤더 width 표시 → "{width}×{height}" reset 버튼 (가로·세로 동시 복원).
      - localStorage 영속 (chat-width-px, chat-height-px), 280~900 / 240~viewport-32 clamp.
      - 누적 486 tests · typecheck OK · build OK · 라이브 검증

   ## ADR-007 Phase B (다음 세션 진입점) — 라이브 백테스트
   목표: 사용자가 파라미터 변경하거나 사전 계산 대상 외 조건을 요청 시 라이브 호출.
   순서:
   1) StockNote engine FastAPI router 완성 (apps/engine/app/api/router.py):
      - POST /backtest/run: { definition, stock_codes, start_date, end_date, params? } → BacktestResult JSON
      - DB price_data 로더 (이번 precompute 스크립트의 fetch_price_data_1y 재사용)
      - request timeout 10s, 결과 캐시 (preset+ticker+period+params hash 키)
   2) systemd-user 서비스 dacon-engine 추가:
      - uvicorn 127.0.0.1:3003, Restart=on-failure, MemoryLimit=2G
      - WorkingDirectory=/home/thk0304/finance_project/주식백로그/apps/engine
      - cloudflared 미노출 (localhost only)
   3) Dacon orchestrator 라이브 패치:
      - execRunBacktest에 옵션 분기: cached(기본) vs live(?live=1 또는 사용자 액션)
      - fetch http://127.0.0.1:3003/backtest/run + AbortController + 5xx/timeout fallback to cached
      - placeholder reason="engine_offline" (cached도 없을 때만)
   4) /strategies UI:
      - preset 정의 파라미터 슬라이더(Phase B에서 활성화)
      - "라이브 재실행" 버튼 — 5~15s loading + 결과 carrier
   5) Codex 1R MAJOR 검수 + 핸드오프

#21 [pending] PDF (피벗 후 새 컨셉 기반 재작성)
#22 [pending] Skills .zip 묶음 (피벗 후 재구성)
```

새 세션에서 **다음 단계 선택 후 재개** (#21 PDF / #22 Skills .zip 묶음).

자율 진행을 원하면:

```bash
cd /home/thk0304/finance_project/dacon_주식바이브코딩/web
claude --dangerously-skip-permissions
```

세션 내 첫 입력 (자율 모드 예시):
```
이 세션은 이전 세션의 후속이야. /home/thk0304/finance_project/dacon_주식바이브코딩/_HANDOFF.md 를 먼저 읽고 §0 즉시 할 일 그대로 진행해줘. <#21 PDF | #22 Skills .zip | Round 3 페르소나> 부터. 권한·확인 없이 알아서 진행. Codex 검토는 1라운드 MAJOR만, 적당히.
```

운영 검증 명령:
```bash
# 라이브
curl -sI https://bamtol.dev/                           # 200
curl -s  https://bamtol.dev/api/health                 # ollama=up 확인
curl -sN -X POST https://bamtol.dev/api/answer/stream -H 'Content-Type: application/json' -d '{"question":"삼성전자 어때?"}' | head -10

# 운영
systemctl --user status dacon-web dacon-tunnel
tail -f /home/thk0304/finance_project/dacon_주식바이브코딩/web/.logs/{dacon-web,dacon-tunnel,healthcheck}.log

# 테스트 / 빌드
cd web && export PATH=$HOME/.local/bin:$PATH && pnpm test:run     # 422 tests
pnpm build && systemctl --user restart dacon-web                  # 코드 변경 후 재배포
```

**검수 정책 메모 (사용자 지침 2026-04-26)**: Codex 사이클은 적당히 — 첫 라운드에서 critical/major 닫고, 그 이후 minor 표기 정합은 1~2 라운드 안에 마감. 완벽주의 사이클 금지.

---

끝.
