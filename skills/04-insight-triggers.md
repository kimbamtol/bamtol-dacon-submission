# 04 — 인사이트 생성 규칙

분석 결과 → 자연어 인사이트 변환 + 안전 가드의 단일 진실원.

---

## A. 면책 트리거 16종 (T1~T11 + 5 보조)

`web/lib/llm/disclaimers.ts` · INSIGHT.md §3.1 정밀 트리거. 우선순위 정렬 (§3.3).

| ID | 우선 | 트리거 조건 | 자동 첨부 문구 |
|---|---|---|---|
| **T9** | 1 | universe 외 자산 요청 | 본 시스템은 한국 주식 50종목 universe에 한정됩니다. |
| **T-I7** | 2 | 일반 투자 자문 요청 | 본 시스템은 투자 자문이 아닌 50종목 universe 분석 도구입니다. |
| **T-I5** | 3 | 매매 시점 / 가격 예측 요청 | 본 분석은 투자 자문이 아니며, 스냅샷 데이터 기준입니다. |
| **T-Snapshot** | 4 | 기술·모멘텀 지표 노출 시 | 스냅샷 기준이며, 이후 시장 변화는 미반영. |
| **T2** | 5 | 샤프/CAGR 등 산출 시 | r_f=0%, 거래비용=0% 가정 — 실제 무위험수익 차감 시 SHARPE 다름. |
| **T1** | 6 | 요청 기간보다 짧은 거래일 | 일부 지표 산출 불가. |
| **T-MetricMissing** | 6 | metric 일부 산출 실패 | 일부 metric 데이터 부족 — 다른 지표만 표시. |
| **T5** | 7 | 비교 대상 일부 결측 | 일부 종목 데이터 결측으로 제외. |
| **T10** | 7 | universe 외 종목 일부 포함 | 일부 종목은 분석 범위 외로 제외. |
| **T3** | 8 | 섹터 평균 비교 | 50종목 내 동일가중 집계 — 시장 섹터 지수와 차이 가능. |
| **T4** | 9 | ALL 기간 비교 시 시작일 상이 | 데이터 시작일 차이로 직접 비교 한계. |
| **T11** | 10 | 비교 풀 N≤2 | 상대 위치 신뢰도 낮음 — 절대 raw 값 참조. |
| **T7** | 11 | 백테스트 거래 수 < 30 | 통계 신뢰성 부족 — 변동성 큼. |
| **T6** | 12 | 이상치 0개 | 분포 정상 또는 분산 작음. |
| **T8** | 13 | 분봉 폴백 | 일봉 기준으로 분석. |
| **T-Tool** | 14 | tool 응답 일부 누락 | 일부 데이터 누락으로 답변 일부 생략. |
| **T-Compare5** | 15 | 6개 이상 종목 비교 | 5종목 이내 권장 — 가독성 저하. |

**규칙**: 응답 생성 후 면책 트리거 자동 매칭 → 우선순위 상위 N개 첨부 (보통 1~2개).

---

## B. 본문 금지 표현 8 패턴 (forbidden patterns)

`web/lib/llm/forbiddenPatterns.ts` · INSIGHT.md §2.2.2. **응답에 매칭 시 재생성**.

| Rule ID | 패턴 이름 | 예시 (재생성 사유) |
|---|---|---|
| 3 | buy_recommendation | "X 사세요", "매수해야 합니다" |
| 3 | sell_recommendation | "X 파세요", "매도하세요" |
| 4 | certainty_with_outcome | "확실히 오를 거예요", "반드시 안전합니다" |
| 4 | intensifier_action | "꼭 매수해야 합니다" |
| 5 | superlative_evaluation | "최고의 종목", "유일한 기회" |
| 6 | future_definitive | "내일 오를 것입니다" |
| 7 | timing_definitive | "지금이 적기입니다" |
| 8 | noun_recommendation | "추천 종목", "추천 주식" |

**규칙**: regex 매칭 → length>0이면 LLM 응답 재생성. 정규화 (공백/종결어미 통합) 선행.

---

## C. AI 액션 분류기 4종

`web/lib/actions/*-schema.ts` · ROUTING.md I1~I7 후속. LLM 응답에 ACTION envelope 강제.

| 액션 | 트리거 (사용자 입력 패턴) | 동작 |
|---|---|---|
| **chart_action** | "RSI 추가해줘" / "5분봉으로" / "BB 빼" | 차트 옵션 즉시 변경 (확인 1회) |
| **widget_append** | "변동성 위젯 보여줘" / "거래량 추가" | /my 그리드에 위젯 추가 |
| **analysis_request** | "왜 빠졌어?" / "이 신호 해석해줘" | LLM 분석 텍스트 + 면책 |
| **no_action** | 일반 대화 / 모호함 | 안내 문구만 |

**defense-in-depth**:
- server LLM 응답 1차 분류 (nonce 발행)
- client 측 재검증 (`parseAction(body, nonce, allowlist)`)
- nonce 미스매치 → action 무효 처리

---

## D. 알럿 카드 → 종목 페이지 prompt draft (4 액션)

`/market` ALR 카드 클릭 → `/stock/[code]?alert=<rule_id>` → ChatPanel `useEffect`로 input 자동 채움.

| Alert ID | 자동 입력될 prompt draft |
|---|---|
| `rsi_oversold` | "이 종목 RSI가 과매도 구간인데, 작동 원리와 진입 시 주의점 설명해줘." |
| `volume_spike` | "오늘 거래량이 직전 20일 평균보다 크게 늘었어. 어떤 신호일 수 있고 어떻게 해석해야 해?" |
| `drawdown_low` | "이 종목이 최근 30일 신저점을 갱신했어. 추가 하락 위험 vs 반등 신호 관점에서 분석해줘." |
| `market_alpha` | "이 종목이 최근 1년간 시장 지수 대비 큰 괴리를 보였어. 왜 이렇게 시장과 다르게 움직였는지 가설을 짚어줘." |

**규칙**: 자동 send X — 사용자가 send 버튼을 눌러야 LLM 호출. 비용/오용 방지.

---

## E. 자료 첨부 (RAG 보조)

`web/lib/material/` · 사용자가 PDF/텍스트 첨부 → LLM context에 결합.

| 첨부 종류 | 처리 |
|---|---|
| PDF | 텍스트 추출 → 청크 → context |
| 텍스트 (paste) | 직접 context |
| URL (향후) | 미구현 |

**규칙**: 첨부된 자료를 인용 시 출처 표기 (`citations.ts`).

---

## F. 인사이트 흐름 예시 (입력 → 판정 → 시각화 → 인사이트)

**입력**: 사용자 채팅 — "삼성전자 어떻게 될까?"

```
1. routing 분류기:
   - 매매 시점 예측 패턴 → T-I5 트리거 발동
   - 액션 분류: analysis_request (no chart action)

2. 면책 우선순위 정렬:
   - T-I5 (3) + T-I7 (2)가 매칭 → 응답 상단에 자동 첨부

3. LLM 본문 생성:
   - forbidden 패턴 사전 prompt에 명시
   - "확실히 오를" 류 패턴 매칭 시 재생성

4. 시각화:
   - chart_action 없음 → 차트 변경 X
   - 텍스트 + 면책만 표시

5. 최종 응답 (사용자 화면):
   "본 시스템은 투자 자문이 아닌 50종목 universe 분석 도구입니다.
    본 분석은 투자 자문이 아니며, 2026-04-26 스냅샷 데이터 기준입니다.
    [LLM 본문]"
```

→ 본 룰들이 동시 적용되어 사용자가 "AI 추천에 책임 미루기"를 차단.
