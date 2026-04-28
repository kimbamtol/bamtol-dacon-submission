"use client";

/**
 * ExpandableChart — 카드 우측 상단의 ⤢ 버튼으로 확대/축소.
 *
 * 정상 상태: children 인라인 렌더.
 * 확대 상태: position: fixed; inset: 4vh; z-index 99 — 화면 거의 전체.
 *           ESC / 배경 클릭 / × 버튼으로 닫힘.
 *
 * lightweight-charts는 ResizeObserver로 컨테이너 변화에 자동 적응.
 */

import { useEffect } from "react";
import { useState } from "react";

type Props = {
  title: string;
  children: React.ReactNode;
  meta?: React.ReactNode;
};

export function ExpandableChart({ title, children, meta }: Props) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [expanded]);

  return (
    <>
      <div className="exp-chart-toolbar">
        <button
          type="button"
          className="exp-chart-btn"
          onClick={() => setExpanded(true)}
          title={`${title} 확대`}
          aria-label={`${title} 확대`}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden
          >
            <path d="M2 5V2h3" strokeLinecap="round" />
            <path d="M9 2h3v3" strokeLinecap="round" />
            <path d="M12 9v3h-3" strokeLinecap="round" />
            <path d="M5 12H2V9" strokeLinecap="round" />
            <path d="M2 2L6 6" strokeLinecap="round" />
            <path d="M12 12L8 8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {!expanded && children}
      {expanded && (
        <>
          {/* 인라인 영역은 placeholder만 — 차트는 모달에서 렌더 */}
          <div className="exp-chart-placeholder muted">
            확대 보기 중. ESC 또는 우측 상단 ×로 닫기.
          </div>
          <div
            className="exp-chart-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => {
              if (e.target === e.currentTarget) setExpanded(false);
            }}
          >
            <div className="exp-chart-modal">
              <div className="exp-chart-modal-header">
                <div className="exp-chart-modal-title">{title}</div>
                {meta && <div className="exp-chart-modal-meta">{meta}</div>}
                <button
                  type="button"
                  className="exp-chart-close"
                  onClick={() => setExpanded(false)}
                  aria-label="닫기"
                  title="닫기 (ESC)"
                >
                  ×
                </button>
              </div>
              <div className="exp-chart-modal-body">{children}</div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
