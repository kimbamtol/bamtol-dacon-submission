# TDD.md — Test-Driven Development workflow

> 작성일: 2026-04-27 (구현 시작 시점)
> Skills 묶음의 마지막 메타 Skill — "어떻게 만들 것인가"의 SSoT.
> 분석 공식은 `ANALYSIS.md`, 라우팅 결정은 `ROUTING.md`가 SSoT. 본 문서는 그 사양을 **테스트로 고정**하는 절차를 정의.

---

## 0. 핵심 원칙

1. **테스트 없는 함수 금지** — 새 함수 추가 ≡ 테스트 먼저 작성.
2. **Red → Green → Refactor** — 실패 확인 → 최소 구현 → 정리.
3. **사양은 Skills 묶음**, **테스트는 그 사양의 인용** — 검증표(V-A·V-R·V-I)를 그대로 테스트 케이스로 변환.
4. **수치 검증은 정확값** — float 비교는 `toBeCloseTo(expected, 4)` 등 명시적 정밀도. 매직 톨러런스 금지.

---

## 1. 적용 범위

| 영역 | TDD 강도 | 비고 |
|---|---|---|
| 분석 함수 (`ANALYSIS §3`) | **풀 TDD** | RETURN/VOL/SHARPE/MDD/RSI/MACD 등 모든 metric — V-A1~V-A20 그대로 |
| 도구 계약 (`ROUTING §5·ANALYSIS §8`) | **풀 TDD** | calcIndicator/getSectorAggregate/findOutliers 입출력 |
| 라우팅 결정 (`ROUTING §5·§7`) | **풀 TDD** | I1~I7 분류, R-1~R-8 위젯 합성 — V-R 그대로 |
| 데이터 검증 (`ANALYSIS §10·§11`) | **풀 TDD** | 결측·universe 외·면책 트리거 |
| AI 해설 정규화 (`INSIGHT §3·§5`) | **풀 TDD** | T1~T11 면책 삽입, 인용 마크업 |
| UI 컴포넌트 (W0~W6, A1~A9) | **부분 TDD** | 핵심 prop 계약 + 스냅샷. 시각 회귀는 manual |
| Gemma 4 라이브 호출 | **통합 1~2개** | 매 테스트 X. 실호출은 smoke 1건 + mocked 단위 |
| 인프라 (cloudflared·systemd) | **검증 스크립트** | TDD X, 헬스체크 cron으로 대체 |

---

## 2. Red → Green → Refactor 사이클

**1) Red** — 테스트 파일에 케이스 1개 작성, 실패 확인.
```bash
pnpm test --run path/to/foo.test.ts
# expect: FAIL
```

**2) Green** — 가장 짧은 코드로 통과. 최적화·일반화 X.
```bash
pnpm test --run path/to/foo.test.ts
# expect: PASS
```

**3) Refactor** — 통과 유지하며 정리. 새 케이스 추가는 1)로 복귀.

**1 사이클 = 1 커밋** 권장. 커밋 메시지:
- `test(metric): RETURN 1M edge case` (Red)
- `feat(metric): impl RETURN to pass V-A2` (Green)
- `refactor(metric): extract pctChange` (Refactor)

---

## 3. 테스트 케이스 출처 (인용 매핑)

| 테스트 파일 | 인용 출처 | 케이스 수 |
|---|---|---|
| `metric.test.ts` | `ANALYSIS §11` V-A1~V-A20 | 20+ |
| `routing.test.ts` | `ROUTING §14` V-R1~V-R12 | 12+ |
| `insight.test.ts` | `INSIGHT §11` V-I1~V-I14 | 14 |
| `tools.test.ts` | `ANALYSIS §8` 도구 계약 | 6 |
| `disclaimer.test.ts` | `INSIGHT §3` T1~T11 + T-I5/T-I7/T-Snapshot/T-MetricMissing/T-Tool/T-Compare5 | 17 |
| `e2e.scenario.test.ts` | `WIDGETS §시나리오` 5케이스 (I1~I7 대표) | 5 |

검증표 갱신 시 테스트도 동일 PR에서 갱신. 사양과 테스트의 시차 X.

---

## 4. 기술 스택

**단일 스택 — Next.js (`ADR-006` 후속)**

| 레이어 | 선택 | 근거 |
|---|---|---|
| 프레임워크 | Next.js 15 (App Router) | VISUALIZATION.md 차트 라이브러리 정렬 |
| 언어 | TypeScript 5+ (strict) | 도구 계약 타입 강제 |
| 패키지 | pnpm | 빠르고 lockfile 안정 |
| 테스트 | **Vitest** + `@testing-library/react` | Jest 대비 ESM·TS 즉시, 속도 우수 |
| UI | Tailwind v4 | DESIGN.md 토큰을 `@theme`로 직결 |
| 차트 | lightweight-charts (시계열) + recharts (보조) + 자체 SVG | VISUALIZATION.md §5 그대로 |
| LLM | Ollama OpenAI 호환 (`localhost:11434/v1`), 모델 `gemma3:4b-it-qat` | ADR-002 |
| 폰트 | Inter + Pretendard + JetBrains Mono | DESIGN.md §2.1 |
| 배포 | bamtol.dev + cloudflared 터널, systemd `next start` | 핸드오프 §4 |

**범위 외**:
- ❌ Python 백엔드 분리 — 분석 함수가 50×252 정도라 TS로 충분
- ❌ 데이터베이스 — 스냅샷 JSON/Parquet (`public/data/`) 정적 로딩
- ❌ 인증 — 공개 데모

---

## 5. StockNote 참조 정책

`/home/thk0304/finance_project/주식백로그/`는 **참고 자산**. 다음 원칙으로 활용:

| 상황 | 처리 |
|---|---|
| 본 프로젝트와 **완전히 동일한 기능**이 검증된 형태로 존재 | 발췌 → 본 프로젝트 인터페이스(`ANALYSIS §8`)에 맞춰 **재작성**. 출처 주석 1줄. |
| 알고리즘 아이디어만 동일 | 참고만, 코드는 본 프로젝트에서 새로 작성 |
| StockNote에 없는 기능 | 본 프로젝트가 SSoT |

**금지**:
- 풀-fork (NestJS·FastAPI 다중 스택 차용)
- 무비판 복붙 (StockNote는 다른 universe·다른 인터페이스)
- 본 프로젝트 사양을 StockNote에 맞춰 변형

**의무**:
- 차용한 코드는 commit 메시지에 `(ref: StockNote/path/to/file)` 명시

---

## 6. 커버리지·검증

| 항목 | 기준 |
|---|---|
| 분석 함수 라인 커버리지 | ≥ 90% |
| 라우팅 결정 분기 커버리지 | ≥ 85% |
| 전체 (UI 제외) | ≥ 80% |
| UI 컴포넌트 | 스냅샷 + 핵심 prop만 (커버리지 미측정) |
| 빌드 통과 조건 | `pnpm test && pnpm typecheck && pnpm lint` |

CI 없이 로컬 pre-commit 훅: `pnpm test --changed --run` 실패 시 커밋 차단.

---

## 7. 첫 사이클 시작점

`ANALYSIS §3.1`의 가장 원시 함수부터 쌓아 올림:

```
pctChange → RETURN(period) → VOL(period) → SHARPE(period, r_f) → MDD(period)
   ↓ 그 다음
RSI(14) → MACD(12,26,9) → STOCH(14,3,3) → BOLLINGER(20,2) → ATR(14)
   ↓ 그 다음
findOutliers(method, threshold) → sectorAggregate → correlation
   ↓ 그 다음
calcIndicator (도구 계약) → ROUTING (intent 분류) → 위젯 컴포지션
   ↓ 그 다음
UI: W0~W6 (mockup → 컴포넌트화) → A1~A9 (답변 위젯)
   ↓ 마지막
Gemma 4 호출 + SSE 스트리밍 + 배포
```

각 단계 = 별도 PR/세션 단위. 모든 커밋은 통과 상태.

---

## 8. 검증 (메타)

| ID | 검증 | 실패 시 |
|---|---|---|
| **V-T1** | `ANALYSIS V-A` 검증표 항목 → `metric.test.ts` 1:1 매핑 | TDD 위반 |
| **V-T2** | 새 분석 함수 PR에 테스트 누락 X | 머지 차단 |
| **V-T3** | 테스트는 사양의 인용 (raw expected 값 직접 산출 X) | 리뷰 차단 |
| **V-T4** | StockNote 차용 코드 출처 주석 누락 X | 리뷰 차단 |
| **V-T5** | 커밋 단위로 항상 green (Red 커밋도 다음 커밋에서 close) | 비콜라보 신호 |

---

## 관련 문서

- `ANALYSIS.md §3·§8·§11` — 함수 사양 + V-A 검증표 (테스트 SSoT)
- `ROUTING.md §5·§14` — 라우팅 + V-R 검증표
- `INSIGHT.md §3·§11` — 면책·인용 + V-I 검증표
- `WIDGETS.md §시나리오` — E2E 5케이스
- `decisions/ADR-006-단일-Next.js-스택.md` — 본 문서 §4 결정 기록 (작성 예정)
