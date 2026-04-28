# ADR-005 — Skills 묶음(.zip) 제출 (단일 Skills.md 거부)

- **상태**: Accepted
- **일자**: 2026-04-26
- **관련 문서**: `CONCEPT.md`

## 컨텍스트

데이콘 규칙: "Skills.md는 1개 또는 여러 개 제출할 수 있습니다. 여러 개 제출할 경우 .zip파일로 제출."

옵션:
- A. 단일 Skills.md (모든 규칙을 한 파일에)
- B. Skills 묶음 (.zip — 기능별·역할별 분리)

## 결정

**옵션 B — Skills 묶음.zip 제출.**

구성 (확정):
- `glossary.md` — 용어집
- `ROUTING.md` — 오케스트레이터 라우팅 규칙
- `ANALYSIS.md` — 지표 계산 공식
- `INSIGHT.md` — AI 해설 톤·면책·인용 규칙
- `VISUALIZATION.md` — 위젯별 차트·축·색 규칙
- `DESIGN.md` — Koyfin 방식 디자인 토큰
- `decisions/ADR-XXX.md` — 핵심 결정 기록 (3~5개)

## 근거

- **차별화 1순위**: 대부분 팀은 단일 Skills.md를 던질 것. 묶음 제출은 "하네스 엔지니어링"이라는 차별화 축을 가시화.
- **메타 챌린지 정면 응답**: 대회의 메타 메시지 = "Skills 문서가 잘 정의되면 AI가 좋은 결과를 만든다." 묶음은 이 메시지를 가장 강하게 시연.
- **유지보수성**: 단일 파일은 1,000줄 넘어가면 가독성 폭락. 분리하면 각 파일이 한 가지 책임에 집중.
- **상호 참조 명시화**: 파일 간 의존을 명시(예: ROUTING이 WIDGETS을 참조, INSIGHT이 ANALYSIS를 참조) → 시스템 구조가 문서 자체로 드러남.

## 결과

작성 순서 (Codex 검증 후 확정):
```
glossary → ROUTING → ANALYSIS → INSIGHT → VISUALIZATION → DESIGN
```
- VISUALIZATION을 ANALYSIS·INSIGHT 뒤로 미룸 — 분석/판단이 굳어진 후에 시각화 규칙이 의미를 가짐 (Codex 권고)

분량 통제 (Codex 권고 — "메타 문서가 제품을 잡아먹지 않도록"):
- **풀 하네스 X** (StockNote 수준의 manifests·schemas·acceptance-criteria 자동 추가 금지)
- 미니멀: 6 Skills + glossary + ADR 3~5개로 시작
- 구현 분기점에서만 `routing-rationale` / `widget-contract` / `demo-limitations` 추가

## 검토한 대안

| 대안 | 폐기 사유 |
|---|---|
| A. 단일 Skills.md | 차별화 약함, 가독성 폭락, 메타 챌린지 시연 약함 |
| 풀 하네스 (StockNote 수준) | 1회성 해커톤에 known-failures 억지로 채우면 가짜 냄새 (Codex 지적) |

## 되돌릴 수 있는가

가능. 제출 직전에 모든 파일을 단일 Skills.md로 합쳐서 추가 제출 가능 (.zip + 단일 둘 다 첨부). 단, 분리된 묶음이 우선 인상.
