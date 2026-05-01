# bamtol-dacon — 주식하는 밤톨이

데이콘 월간 해커톤 "투자 데이터를 시각화하라" 출품작.
**한국 50종 분석 + 미국 50/코인 4 시각화 PoC AI 튜터 대시보드** (Koyfin × TradingView × Gemma 4).
- 분석 universe(상관관계·이상징후·사전 계산 백테스트·자연어 답변 라우터): 한국 50종 한정 (ADR-003)
- 표시 universe(`/market` 4탭 / `/explore` 4탭 / `/stock/[code]` 통화 인지 차트): KR 50 + US 50 + Crypto 4 (ADR-009)

라이브: https://bamtol.dev

---

## 컨셉 (ADR-006)

기본 주식 앱(Koyfin/TradingView 스타일) + 종목별 우측 AI 코파일럿.
첫 진입 `/market`, 종목 상세 `/stock/[code]` (차트 65 + AI 채팅 35).

**Skills.md** = 분석 규칙 + 시각화 기준 + 인사이트 규칙의 단일 진실원.
바이브코딩(Claude Code + Codex)으로 ADR/기획문서 → 코드 자동 생성.

## 구조

```
.
├── README.md                  # 본 문서
├── 내용.md                     # 대회 평가 기준 (운영자 제공)
├── CONCEPT.md / DESIGN.md / ROUTING.md / ANALYSIS.md / INSIGHT.md
├── WIDGETS.md / VISUALIZATION.md / TDD.md / IMPROVEMENTS.md
├── _HANDOFF.md                # 작업 인계 노트
├── 개선사항.md
├── glossary.md / rule.md
├── mockup.html / mockups/     # 시각 mockup
├── decisions/                 # ADR-001 ~ ADR-007
└── web/                       # Next.js 16 / React 19 / lightweight-charts v5
    ├── app/                   # 7 페이지 (market/stock/strategies/backtesting/my/explore/watchlist/findings)
    │   ├── api/               # /api/answer, /chat, /backtest/run, /stock/[code]/ohlcv, ...
    │   ├── backtesting/       # 라이브 백테스트 (engine 호출)
    │   ├── strategies/        # 사전 계산 결과 비교 + 사용자 정의 빌더
    │   └── components/        # 차트, 채팅, 글로벌 헤더
    └── lib/
        ├── backtest/          # results.json 19.4MB (50종목 × 10 preset × 1Y 사전 계산)
        ├── strategy-tuning/   # 사용자 정의 전략 spec + localStorage store
        ├── indicators/        # RSI/MACD/BB/MA/Stochastic 시리즈
        ├── llm/ orchestrator/ routing/ tools/ # AI 액션 분류기 + 면책 트리거
        └── data/              # StockNote DB 어댑터 (TimescaleDB on Docker)
```

## 페이지

| 라우트 | 설명 |
|---|---|
| `/market` | 시장 개요 (W0/W1/W2 + "오늘의 핫 종목") |
| `/stock/[code]` | 종목 상세 차트 65 + AI 코파일럿 35 |
| `/strategies` | 사전 계산 백테스트 (50×10 preset×1Y) + 사용자 정의 전략 빌더 |
| `/backtesting` | 라이브 백테스트 (StockNote engine 호출, baseline vs 전략) |
| `/my` | 나만의 대시보드 (자연어→위젯 그리드) |
| `/explore` | 종목 탐색 |
| `/watchlist` | 워치리스트 |
| `/findings` | 발견 로그 (준비 중) |

## 시스템 (운영)

- **dacon-web.service** (systemd --user, port 3002): Next.js production
- **dacon-engine.service** (systemd --user, port 8000): StockNote FastAPI
- **dacon-tunnel.service**: cloudflared → bamtol.dev
- **healthcheck.sh** (cron 5분): 다운 시 자동 재시작

## 외부 의존

- **StockNote engine**: `/home/thk0304/finance_project/주식백로그/apps/engine/` (이 repo에 미포함)
- **TimescaleDB**: Docker container `stocknote-db`
- **KIS API**: ETL `apps/engine/app/data/seed_full_intervals.py`로 사전 적재된 50종목 × 7 인터벌

## 개발

```bash
cd web
pnpm install
pnpm dev          # 개발 서버 (port 3000)
pnpm build && pnpm start --port 3002   # 프로덕션
pnpm typecheck
pnpm test:run
```
