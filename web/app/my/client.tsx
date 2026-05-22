"use client";

/**
 * 나만의 대시보드 — localStorage에 위젯 ID 배열 영속.
 *
 * 정책 (사용자 결정 Q1=a, 2026-04-27):
 *   - localStorage key: `dacon:my-dashboard:v1`
 *   - 값: WidgetId[] (순서 = 화면 표시 순서)
 *   - 중복 방지, 7개 위젯 모두 추가/제거 가능
 *   - 비어있으면 "위젯을 추가해 시작" 안내
 *   - 순서 변경: 단순 ↑/↓ 버튼 (드래그앤드롭은 후속)
 */

import { useEffect, useRef, useState } from "react";
import { WIDGET_REGISTRY, type WidgetId } from "../widgets/default";
import { GenericChatPanel } from "@/app/components/chat/generic-chat-panel";
import {
  parseMyAction,
  summarizeMyAction,
  type MyAction,
} from "@/lib/actions/my-schema";

const STORAGE_KEY = "dacon:my-dashboard:v1";
const DEFAULT_LAYOUT: WidgetId[] = ["W0", "W3"]; // 새 사용자에게 추천 시작점
// W5는 Cycle 11에서 CTA로 강등 + DEFAULT에서 제거. 위젯 추가 메뉴에서도 숨김 (/strategies로 직접 안내).
const ALL_WIDGET_IDS: WidgetId[] = ["W0", "W1", "W2", "W3", "W4", "W6"];

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; layout: WidgetId[] };

function loadLayout(): WidgetId[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT;
    return parsed.filter((x): x is WidgetId =>
      ALL_WIDGET_IDS.includes(x as WidgetId),
    );
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function saveLayout(layout: WidgetId[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // 저장 실패는 silent (private mode 등)
  }
}

export function MyDashboardClient() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const chatKey = useRef(`my-${Date.now()}`).current;

  useEffect(() => {
    const id = window.setTimeout(() => {
      setState({ kind: "ready", layout: loadLayout() });
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const update = (next: WidgetId[]) => {
    setState({ kind: "ready", layout: next });
    saveLayout(next);
  };

  const layout = state.kind === "ready" ? state.layout : [];
  const remaining = ALL_WIDGET_IDS.filter((id) => !layout.includes(id));

  const add = (id: WidgetId) => update([...layout, id]);
  const remove = (id: WidgetId) => update(layout.filter((x) => x !== id));
  const moveUp = (i: number) => {
    if (i <= 0) return;
    const next = [...layout];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    update(next);
  };
  const moveDown = (i: number) => {
    if (i >= layout.length - 1) return;
    const next = [...layout];
    [next[i + 1], next[i]] = [next[i], next[i + 1]];
    update(next);
  };
  const reset = () => update(DEFAULT_LAYOUT);
  const clear = () => update([]);

  const applyAction = (a: MyAction) => {
    switch (a.kind) {
      case "add_widget":
        if (!layout.includes(a.widgetId)) update([...layout, a.widgetId]);
        break;
      case "remove_widget":
        update(layout.filter((x) => x !== a.widgetId));
        break;
      case "reorder_widgets":
        // 사용자 보유 위젯만 추출 (추가 X — reorder는 순서만 바꿈).
        update(a.order.filter((w) => layout.includes(w)) as WidgetId[]);
        break;
      case "reset_layout":
        update(DEFAULT_LAYOUT);
        break;
      case "no_action":
        break;
    }
  };

  return (
    <main className="dashboard my-grid">
      <div className="my-main">
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">·</span>위젯 관리
          </div>
          <div className="card-meta">
            이 브라우저에 저장 · 다른 기기에는 동기화되지 않음
          </div>
        </div>
        <div className="my-controls">
          <div className="my-add">
            <span className="dim num">추가:</span>
            {remaining.length === 0 ? (
              <span className="muted">모든 위젯이 추가됨</span>
            ) : (
              remaining.map((id) => {
                const meta = WIDGET_REGISTRY[id];
                // label "W0 · 오늘의 발견"에서 종속명만 추출
                const shortName = meta.label.split("·").slice(1).join("·").trim() || id;
                return (
                  <button
                    key={id}
                    type="button"
                    className="my-add-btn"
                    onClick={() => add(id)}
                    title={meta.description}
                  >
                    <span className="my-add-btn-plus">+</span>
                    <span className="my-add-btn-id">{id}</span>
                    <span className="my-add-btn-name">{shortName}</span>
                  </button>
                );
              })
            )}
          </div>
          <div className="my-actions">
            <button type="button" className="my-action-btn" onClick={reset}>
              기본값 복구
            </button>
            <button
              type="button"
              className="my-action-btn neg"
              onClick={clear}
              disabled={layout.length === 0}
            >
              모두 제거
            </button>
          </div>
        </div>
      </section>

      {layout.length === 0 ? (
        <section className="card placeholder-card">
          <div className="card-header">
            <div className="card-title">
              <span className="widget-id">·</span>비어있음
            </div>
            <div className="card-meta">위젯을 추가해 시작하세요</div>
          </div>
          <div className="placeholder-body">
            <p className="muted">
              위쪽의 “+ Wn” 버튼을 눌러 위젯을 추가하면 본 영역에 즉시 렌더됩니다.
            </p>
          </div>
        </section>
      ) : (
        <div className="my-layout">
          {layout.map((id, i) => (
            <div className="my-slot" key={id}>
              <div className="my-slot-toolbar">
                <span className="dim num">{i + 1}번 위치</span>
                <button
                  type="button"
                  className="slot-btn"
                  onClick={() => moveUp(i)}
                  disabled={i === 0}
                  aria-label="위로"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="slot-btn"
                  onClick={() => moveDown(i)}
                  disabled={i === layout.length - 1}
                  aria-label="아래로"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="slot-btn neg"
                  onClick={() => remove(id)}
                  aria-label="제거"
                >
                  ×
                </button>
              </div>
              {WIDGET_REGISTRY[id].render()}
            </div>
          ))}
        </div>
      )}

      <div className="footer-note">
        나만의 대시보드 · 이 브라우저에 저장 · 본 정보는 투자 자문이 아닙니다
      </div>
      </div>

      <aside className="my-chat-area">
        <GenericChatPanel<MyAction>
          apiPath="/api/my/chat/stream"
          body={{ layout }}
          parseAction={(text, nonce) => parseMyAction(text, nonce)}
          summarizeAction={summarizeMyAction}
          applyAction={applyAction}
          headerLabel="튜터"
          headerMeta=""
          contextKey={chatKey}
          introMessage={`안녕하세요. **나만의 대시보드 큐레이터**입니다. 현재 ${layout.length}개 위젯을 보고 있어요.\n\n**\`#\`로 시작하면 액션** (예: \`#W3 위젯 추가\`, \`#W6 제거\`).\n그 외 자연어는 정보 답변.`}
          contextSwitchMessage={`보유 위젯 (${layout.length}): ${layout.join(", ") || "없음"}`}
          suggestions={[
            "어떤 위젯이 좋을까?",
            "위험 모니터링 강화",
            "#W3 위젯 추가",
            "#기본 layout으로 복원",
          ]}
          placeholder="질문은 자연어 / 액션은 # 으로 시작 (예: #W6 위젯 추가)"
        />
      </aside>
    </main>
  );
}
