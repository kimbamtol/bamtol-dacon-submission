"use client";

/**
 * W0 — 오늘의 발견 (R3-15: 카드 클릭 시 reasoning expand).
 *
 * 정적 fixture 3건. 각 카드에 reasoning(왜 발견했는지)을 동봉. 클릭 시 카드
 * 자체가 확장되어 산출 근거 + 도구·메트릭 + W2/W4/W5 연결 안내를 보여준다.
 */

import { useState } from "react";
import Link from "next/link";

type Finding = {
  id: string;
  cat: string;
  headline: string;
  raw: { primary: string; primaryTone?: "pos" | "neg" | "neu"; secondary?: string; secondaryNum?: string };
  evidence: { label: string; href?: string };
  reasoning: {
    summary: string;
    method: string[];
    caveat?: string;
  };
};

const FINDINGS: Finding[] = [
  {
    id: "f1",
    cat: "이상치 신호",
    headline: "반도체 섹터, 1주 +3.4%로 선정 50종목 톱",
    raw: { primary: "+3.4%", primaryTone: "pos", secondary: "평균 대비", secondaryNum: "+2.1σ" },
    evidence: { label: "→ W2 종목 히트맵", href: "#W2" },
    reasoning: {
      summary:
        "최근 1주 섹터 평균 등락률을 50종목 동일가중으로 집계했을 때 반도체(7종목 평균)가 +3.4%로 12개 섹터 중 1위를 기록했습니다. 50종목 전체 평균 대비 +2.1σ로, 통상 ±2σ를 outlier 판정 기준으로 삼는 정책에서 ‘유의미한 이상치’로 분류됩니다.",
      method: [
        "도구: getSectorAggregate(period=1W, gicsLevel=섹터, weighting=equal)",
        "메트릭: RETURN(period=1W) — 7거래일 누적 수익률, 수정주가 종가 기준",
        "outlier 판정: zscore (50종목 평균 대비), 임계 ±2σ",
      ],
      caveat:
        "표본 50종목·1주는 작아 변동성이 큼. 1M / 3M 기간으로 W2 토글하면 추세 지속 여부를 확인할 수 있습니다.",
    },
  },
  {
    id: "f2",
    cat: "구조적 패턴",
    headline: "금융 5종목 평균 상관 0.82 — 분산 효과 약함",
    raw: { primary: "ρ 0.82", primaryTone: "neu", secondary: "클러스터", secondaryNum: "5종목" },
    evidence: { label: "→ W4 변동성·모멘텀", href: "#W4" },
    reasoning: {
      summary:
        "KB금융·신한지주·하나금융·우리금융·DGB금융 5종목의 일간 수익률 상관행렬(252거래일 윈도우)을 계산한 결과 평균 Pearson ρ = 0.82로 나타났습니다. 50종목 전체 평균(약 0.45)에 비해 매우 높아 같은 그룹으로 묶기 좋은 클러스터입니다. 이 5종목을 모두 보유하더라도 분산 효과는 1종목과 큰 차이가 없습니다.",
      method: [
        "도구: getCorrelation(tickers=5, period=1Y, method=pearson)",
        "행렬 평균은 대각선 제외 상삼각 평균 (10개 페어)",
        "참고: zero-variance ticker는 NaN 처리 후 평균에서 제외",
      ],
    },
  },
  {
    id: "f3",
    cat: "전략 인사이트",
    headline: "모멘텀60D 백테스트, 1Y 샤프 1.42로 8개 전략 중 톱",
    raw: { primary: "SHARPE 1.42", primaryTone: "neu", secondary: "MDD", secondaryNum: "−18.0%" },
    evidence: { label: "→ W5 전략 5축 톱3", href: "#W5" },
    reasoning: {
      summary:
        "8개 백테스트 전략(모멘텀60D / RSI역추세 / 저변동성 등)을 1년 윈도우로 실행한 결과 모멘텀60D가 샤프 1.42로 1위입니다. 단 MDD가 -18.0%로 다른 전략 대비 깊은 편이라, 위험감수형 투자자에게만 적합합니다.",
      method: [
        "도구: runBacktest(period=1Y, transaction_cost=0%) → getStrategyRanking(metric=SHARPE)",
        "샤프: 일간 수익률 mean / sample stdev × √252 (r_f=0% 가정 → T2 면책)",
        "MDD: rolling max equity 대비 최대 낙폭",
      ],
      caveat:
        "거래비용 0% 가정은 실거래 시 과대평가 위험이 있습니다. 시연 단계 한정 가정이며 실투자 의사결정에 그대로 사용하지 마세요.",
    },
  },
];

export function W0Findings() {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section className="card w0">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">W0</span>오늘의 발견
        </div>
        <div className="card-meta">갱신 02:00 KST · Gemma 4 · 카드 클릭 시 산출 근거</div>
      </div>
      <div className="findings">
        {FINDINGS.map((f) => {
          const open = openId === f.id;
          return (
            <article
              key={f.id}
              className={`finding finding-clickable${open ? " is-open" : ""}`}
            >
              <button
                type="button"
                className="finding-button"
                aria-expanded={open}
                aria-controls={`reason-${f.id}`}
                onClick={() => setOpenId(open ? null : f.id)}
              >
                <div className="cat">
                  {f.cat}
                  <span className="finding-toggle" aria-hidden>
                    {open ? "▾" : "▸"}
                  </span>
                </div>
                <div className="headline">{f.headline}</div>
                <div className="raw">
                  <span className={`num ${f.raw.primaryTone ?? "neu"}`}>
                    {f.raw.primary}
                  </span>
                  {f.raw.secondary && (
                    <>
                      {" "}
                      <span className="dim">·</span> {f.raw.secondary}{" "}
                      <span className="num">{f.raw.secondaryNum}</span>
                    </>
                  )}
                </div>
                <div className="evidence">{f.evidence.label}</div>
              </button>
              {open && (
                <div className="finding-reason" id={`reason-${f.id}`}>
                  <div className="reason-section">
                    <div className="reason-label">왜 이 발견인가</div>
                    <p>{f.reasoning.summary}</p>
                  </div>
                  <div className="reason-section">
                    <div className="reason-label">산출 방법</div>
                    <ul>
                      {f.reasoning.method.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  {f.reasoning.caveat && (
                    <div className="reason-section">
                      <div className="reason-label">주의</div>
                      <p className="muted">{f.reasoning.caveat}</p>
                    </div>
                  )}
                  <div className="reason-cta">
                    <Link href="/explore" className="reason-link">
                      종목 탐색에서 이어보기 →
                    </Link>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
