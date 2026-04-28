# ADR-002 — Gemma 4 라이브 호출 (사전 캐싱 X)

- **상태**: Accepted
- **일자**: 2026-04-26
- **관련 문서**: `CONCEPT.md`

## 컨텍스트

데이콘 규칙: "외부 API 사용 시 심사자가 별도 키 없이 확인 가능해야 함." 우리 시스템은 LLM(Gemma 4 via Ollama)을 핵심에 사용하는데, 이 제약을 어떻게 충족시킬지 결정해야 했다.

검토한 옵션:
- A. 사전 캐싱 — 샘플 질문 5~6개 응답 미리 저장
- B. Groq 무료 API
- C. Cloudflare Workers AI
- D. 자체 서버에서 Gemma 4 24/7 가동

## 결정

**옵션 D — 자체 서버에서 Ollama Gemma 4 24/7 가동.**

- 사용자가 보유한 전용 서버 + bamtol.dev 도메인 + cloudflared 터널 사용
- 심사자는 도메인을 통해 라이브 endpoint 접근, 키 불필요
- 모든 사용자 질문을 라이브로 처리

## 근거

- **시연 임팩트**: 사전 캐싱은 데모처럼 보이고, 클라우드 모델은 차별화 약화. 자체 가동 Gemma 4가 "AI 오케스트레이션"을 가장 정직하게 시연.
- **데이터 정합성**: 라이브로 백테스트 엔진까지 호출하는 시연 가능 — 다른 팀이 흉내 못 냄.
- **공모전 규칙 충족**: cloudflared 터널은 외부 접근 가능 endpoint를 제공하므로 "키 없이 확인 가능" 조항 충족.
- **운영 비용**: 사용자 자산 활용 — 추가 비용 0 (전기료 외).

## 결과

운영 부담:
- systemd로 Ollama·NestJS·FastAPI·Next.js·cloudflared 자동기동 등록 필요
- IP당 rate limit (어뷰징 방어)
- prompt 최대 길이 제한
- 헬스체크 cron + 다운 시 알림

UX 영향:
- Gemma 4 첫 토큰 지연 → SSE 스트리밍 UI 필수 (StockNote 자산 재활용)
- 안전 장치: prompt injection 방어, "투자 자문 아님" 면책 자동 삽입 (`INSIGHT.md` 규칙)

## 검토한 대안

| 대안 | 폐기 사유 |
|---|---|
| A. 사전 캐싱 | 시연 임팩트 약함, 자유 질문 불가 |
| B. Groq 무료 API | API 키 노출 부담, 무료 한도 위험, 차별화 약함 |
| C. Cloudflare Workers AI | 모델 선택 제한, 차별화 약함 |

## 되돌릴 수 있는가

옵션 A로 fallback 가능. 심사 직전 서버 다운 우려 시 사전 캐싱된 응답 세트를 hot standby로 준비. 다만 시연 임팩트 손실.
