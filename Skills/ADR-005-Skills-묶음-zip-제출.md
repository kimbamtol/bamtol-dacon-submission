# ADR-005 — Skills 묶음(.zip) 제출 (단일 Skills.md 거부)

- **상태**: Accepted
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

- **메시지의 시각화**: "Skills 문서가 잘 정의되면 AI가 좋은 결과를 만든다"는 본 대회 핵심 메시지를, 묶음 구조 자체로 표현.
- **유지보수성**: 단일 파일은 1,000줄을 넘기면 가독성이 떨어짐. 분리하면 각 파일이 하나의 책임에 집중.
- **상호 참조 명시화**: 파일 간 의존을 표면화 (예: ROUTING이 WIDGETS을 참조, INSIGHT이 ANALYSIS를 참조) → 시스템 구조가 문서 구조로 드러남.

## 결과

작성 순서:
```
glossary → ROUTING → ANALYSIS → INSIGHT → VISUALIZATION → DESIGN
```
- VISUALIZATION을 ANALYSIS·INSIGHT 뒤로 미룸 — 분석/판단이 굳어진 후에 시각화 규칙이 의미를 가짐.

분량 통제 — "메타 문서가 제품을 잡아먹지 않도록":
- **풀 하네스는 지양** (manifests·schemas·acceptance-criteria 자동 추가 금지)
- 미니멀: 5 Skills + 인덱스 + 핵심 ADR 부록으로 시작
- 구현 분기점에서만 `routing-rationale` / `widget-contract` / `demo-limitations` 추가
