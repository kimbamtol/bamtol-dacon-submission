"use client";

/**
 * GuideTour — 첫 방문자 자동 가이드 투어 (스포트라이트 워크스루).
 *
 * 동작:
 *   - 첫 진입 시 localStorage(dacon:guide-tour:v1)에 기록 없으면 자동 시작.
 *   - 각 step의 sel(CSS 셀렉터)로 DOM 요소를 찾아 스포트라이트 + 설명 카드 표시.
 *   - sel=null이면 화면 중앙 환영 카드.
 *   - 타깃을 못 찾으면(딥링크 첫 진입 등) 해당 step은 중앙 카드로 graceful fallback.
 *   - 건너뛰기/시작하기 시 localStorage 기록 → 다시 안 뜸.
 *
 * 레이아웃(사이드바·헤더)에 의존하므로 RootLayout body에 마운트한다.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

const TOUR_KEY = "dacon:guide-tour:v1";
const PAD = 6; // 스포트라이트가 타깃보다 넓게 잡는 여백
const GAP = 14; // 스포트라이트와 카드 사이 간격
const CARD_W = 300;

type Pos = "right" | "left" | "top" | "bottom" | "center";

type TourStep = {
  /** CSS 셀렉터. null이면 중앙 환영 카드. */
  sel: string | null;
  title: string;
  text: string;
  pos: Pos;
};

const STEPS: TourStep[] = [
  {
    sel: null,
    title: "주식하는 밤톨이에 오신 걸 환영해요",
    text: "처음이시죠? 30초만에 메뉴를 안내해 드릴게요. 왼쪽 사이드바가 모든 화면 이동의 중심이에요.",
    pos: "center",
  },
  {
    sel: '[data-tour="nav-explore"]',
    title: "종목 탐색",
    text: "한국·미국·코인 종목을 그리드로 둘러보고, 클릭하면 상세 차트로 들어가요.",
    pos: "right",
  },
  {
    sel: '[data-tour="nav-watchlist"]',
    title: "워치리스트",
    text: "관심 종목을 모아 시세와 등락을 한 화면에서 추적해요.",
    pos: "right",
  },
  {
    sel: '[data-tour="nav-market"]',
    title: "시장 개요",
    text: "지수·급등락·섹터 흐름을 요약해서 보여주는 첫 화면이에요.",
    pos: "right",
  },
  {
    sel: '[data-tour="nav-strategies"]',
    title: "전략 비교",
    text: "RSI·골든크로스 같은 매매 전략의 성과를 나란히 비교해요.",
    pos: "right",
  },
  {
    sel: '[data-tour="nav-backtesting"]',
    title: "백테스팅",
    text: "전략을 과거 데이터로 돌려 수익률·승률·매매 횟수를 확인해요.",
    pos: "right",
  },
  {
    sel: '[data-tour="nav-my"]',
    title: "나만의 대시보드",
    text: "원하는 위젯만 골라 나만의 투자 화면을 직접 구성해요.",
    pos: "right",
  },
  {
    sel: ".stock-search-wrap",
    title: "종목 검색",
    text: "종목명·코드·별칭을 입력하면 어디서든 바로 종목 페이지로 이동해요.",
    pos: "bottom",
  },
  {
    sel: ".generic-chat-panel",
    title: "AI 튜터",
    text: "궁금한 건 AI 튜터에게 물어보세요. # 으로 시작하면 명령도 바로 실행해요.",
    pos: "left",
  },
];

type Rect = { top: number; left: number; width: number; height: number };

export function GuideTour() {
  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState(false);
  const [idx, setIdx] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardPos, setCardPos] = useState<{ left: number; top: number } | null>(
    null,
  );
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    let seen = false;
    try {
      seen = !!window.localStorage.getItem(TOUR_KEY);
    } catch {
      // private mode 등 — 그냥 투어 표시
    }
    if (!seen) {
      // 페이지가 렌더링될 시간을 준 뒤 시작
      const t = setTimeout(() => setActive(true), 700);
      return () => clearTimeout(t);
    }
  }, []);

  const finish = useCallback(() => {
    setActive(false);
    try {
      window.localStorage.setItem(TOUR_KEY, "1");
    } catch {
      // silent
    }
  }, []);

  const next = useCallback(() => {
    setIdx((i) => {
      if (i >= STEPS.length - 1) {
        finish();
        return i;
      }
      return i + 1;
    });
  }, [finish]);

  const prev = useCallback(() => {
    setIdx((i) => Math.max(0, i - 1));
  }, []);

  // 현재 step 타깃 위치 측정 (resize·scroll 시 재계산)
  useLayoutEffect(() => {
    if (!active) return;
    const step = STEPS[idx];
    if (!step || !step.sel) {
      setRect(null);
      return;
    }
    let cancelled = false;
    const measure = () => {
      const el = document.querySelector(step.sel as string);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (!cancelled) {
        setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      }
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active, idx]);

  // 설명 카드 위치 계산
  useLayoutEffect(() => {
    if (!active) return;
    const step = STEPS[idx];
    const card = cardRef.current;
    if (!step || !card) return;
    const cw = card.offsetWidth || CARD_W;
    const ch = card.offsetHeight || 170;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (!step.sel || !rect) {
      setCardPos({ left: (vw - cw) / 2, top: (vh - ch) / 2 });
      return;
    }

    let left = 0;
    let top = 0;
    switch (step.pos) {
      case "right":
        left = rect.left + rect.width + GAP;
        top = rect.top;
        break;
      case "left":
        left = rect.left - cw - GAP;
        top = rect.top;
        break;
      case "bottom":
        left = rect.left;
        top = rect.top + rect.height + GAP;
        break;
      case "top":
        left = rect.left;
        top = rect.top - ch - GAP;
        break;
      default:
        left = (vw - cw) / 2;
        top = (vh - ch) / 2;
    }
    left = Math.max(12, Math.min(left, vw - cw - 12));
    top = Math.max(12, Math.min(top, vh - ch - 12));
    setCardPos({ left, top });
  }, [active, idx, rect]);

  // Esc로 건너뛰기
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, finish]);

  if (!mounted || !active) return null;
  const step = STEPS[idx];
  if (!step) return null;
  const hasSpotlight = !!step.sel && !!rect;

  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-label="가이드 투어">
      <div className="tour-blocker" />
      {hasSpotlight ? (
        <div
          className="tour-spotlight"
          style={{
            top: (rect as Rect).top - PAD,
            left: (rect as Rect).left - PAD,
            width: (rect as Rect).width + PAD * 2,
            height: (rect as Rect).height + PAD * 2,
          }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div
        ref={cardRef}
        className={`tour-card${hasSpotlight ? "" : " tour-card-center"}`}
        style={
          cardPos
            ? { left: cardPos.left, top: cardPos.top }
            : { visibility: "hidden" }
        }
      >
        <span className="tour-step-label">
          STEP {idx + 1} / {STEPS.length}
        </span>
        <div className="tour-title">{step.title}</div>
        <div className="tour-text">{step.text}</div>
        <div className="tour-foot">
          <button type="button" className="tour-skip" onClick={finish}>
            건너뛰기
          </button>
          <div className="tour-foot-right">
            {idx > 0 && (
              <button type="button" className="tour-prev" onClick={prev}>
                이전
              </button>
            )}
            <button type="button" className="tour-next" onClick={next}>
              {idx === STEPS.length - 1 ? "시작하기" : "다음"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
