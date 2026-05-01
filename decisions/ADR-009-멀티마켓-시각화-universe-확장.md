# ADR-009 — 멀티마켓 시각화 universe 확장 (분석 universe vs 표시 universe 분리)

- **상태**: 채택 (2026-05-01)
- **superseded**: ADR-003 (50종목 universe 한정) — partial
- **관련 ADR**: ADR-003 / ADR-006 / ADR-008

## 컨텍스트

ADR-008(자산군 어댑터 PoC, 2026-04-29)에서 백테스트·데이터 레이어 차원의 자산군 어댑터(`korea-equity` / `us-equity` / `fx`)를 도입해 ADR-003 한계를 데이터 차원에서 우회. 그러나 시각화 페이지(`/market`, `/explore`, `/stock/[code]`)는 여전히 한국 50종 universe에 결합되어 있어 멀티자산 흐름이 단절된 상태였다.

2026-05-01 작업에서 시각화 페이지를 멀티마켓으로 확장하면서 ADR-003의 "50종목 한정" 정책과 정면으로 충돌. 결정 문서 부재 상태로 multi-commit 진행했음을 #3 분할 커밋(`2bf53c4..86c08ee`)에서 확인 → 본 ADR로 사후 정합화.

## 결정

**universe 개념을 두 축으로 분리한다.**

| 축 | 범위 | 용도 | 변경 |
|---|---|---|---|
| **분석 universe** (`lib/routing/universe.ts` `UNIVERSE`) | 한국 주식 50종 | Skills.md 분석 규칙(RSI/MACD/BB/MA), 상관관계 50×50, 이상징후 4룰, 백테스트 사전 계산(50×10×1Y), AI 라우터의 의도-종목 매핑 | **변경 없음** — ADR-003 분석 우위는 그대로 유지 |
| **표시 universe** (`lib/data/quotes-by-market.ts` + `stocks` 테이블) | KR 50 + US 50 + Crypto 4 (PoC 합 ~104종) | `/market` 4탭 / `/explore` 4탭 / `/stock/[code]` 통화 인지 차트 / 종목 채팅(통화 분기) | **확장** |

분석/표시 분리의 이유: 50종 universe는 ADR-003에 명시된 대로 **상관관계 50×50 시각화 가능 한계**, **AI 라우터 추론 부담 최소화**, **백테스트 풀 매트릭스(50×10×1Y) 사전 계산** 등의 **분석 차원의 이점**을 제공한다. 이를 깨면 차별화 위젯(W4·A6)이 무너진다. 반면 시각화 차원에서는 "한국만"이 오히려 평가 항목 1(범용성)에 부정적. 두 축이 다른 트레이드오프를 가진다는 사실을 인정.

## 결과 — 코드/UX 매핑

### 5/1 작업에서 이미 반영된 것
- `/market` 4탭 (Overview/KR/US/CRYPTO) — KR 탭만 ALR/COR/W0/W1/W2 (분석 universe 활용), US/CRYPTO 탭은 변동률 순위 테이블 (표시 universe만 활용). 콜아웃에서 "ALR/COR 등 고급 분석은 KR 한정 PoC, Skills.md 자산군 무관 설계로 확장 가능" 명시 (commit `9db1ef7`).
- `/explore` 4탭 — 종목 그리드는 표시 universe, 채팅 코파일럿은 분석 universe(KR 50) 한정 + US/Crypto 종목 질문 시 종목 페이지 진입 안내(commit `a947c82` + `65ea794`).
- `/stock/[code]` — 통화 인지 차트 + 채팅. KR(KRW)은 50종 universe list 부착, USD는 단일 종목 한정 규칙으로 분기(commit `77ad9e7` + `65ea794`).
- 데이터 레이어 — `lib/data/{indices,quotes-by-market,fx,stock-meta}.ts` + `/api/fx` + `/api/internal/refresh-market-caches` (commit `3ff2bc9` + `facec58`).

### 분석 universe(50종) 미변경 항목
- `lib/routing/universe.ts` `UNIVERSE` — 50종 그대로
- `lib/orchestrator/execute.ts` 도구 실행기 — `getCorrelation`/`findOutliers`/`getSectorHeatmap`/`getSectorAggregate`는 KR universe만 인덱스
- `lib/backtest/results.ts` 사전 계산 50×10×1Y — 변경 없음
- `routing/router.ts` LLM 분류기 + 키워드 폴백 — 50종 가정 유지
- `/api/answer/stream`(자연어 답변) — 50종 가정 유지

### 알려진 갭(시연 디스클로저로 처리)
- `/api/explore/chat/stream`은 selectedBucket을 받지 않음. 미국·코인 종목 추천 의도 채팅은 "종목 페이지로 진입 안내" + no_action으로 차단.
- `/market` US/CRYPTO 탭은 변동률 순위 + 가격 표 위주, 한국 탭에 있는 ALR/COR 같은 고급 분석 카드 없음. 콜아웃에서 PoC 한정임을 명시.
- `lib/data/snapshot.ts` fixture는 KR 50종 한정 (개선리스트 #4 server-only 가드와 별개로, US/Crypto는 DB 우선만).

### 미해결 → 후속 항목
- 본격 멀티마켓 분석을 원한다면 별도 ADR 발행 후 다음 단계:
  - 표시 universe로 상관관계/이상징후 확장 (US-only, CRYPTO-only, 또는 cross-market)
  - exploreChatPrompt에 bucket-aware buildAllowedScope (selectedBucket → bucket별 universe list)
  - 자연어 답변 라우터(I1~I7)에 자산군 슬롯 추가

## 관련 ADR 갱신

- **ADR-003** → 본 ADR로 partial superseded. 분석 universe 한정 결정은 살아있음. 시각화 universe 한정 결정은 본 ADR로 대체.
- **ADR-006** (Koyfin × AI 코파일럿) → 영향 없음. 종목 페이지 65/35 레이아웃은 통화 인지로 확장됐을 뿐.
- **ADR-008** (자산군 어댑터 PoC) → 본 ADR이 후속 단계. ADR-008이 데이터 레이어를 열었고 본 ADR이 시각화 레이어를 확장.

## 되돌릴 수 있는가

가능. `/market`/`/explore` 4탭을 1탭(KR)으로 축소하고 `lib/data/{indices,quotes-by-market,fx,stock-meta}.ts`를 제거하면 된다. 단 `stocks` 테이블의 US/Crypto 행은 보존해도 무관(분석 universe 인덱스 경로에 영향 없음).
