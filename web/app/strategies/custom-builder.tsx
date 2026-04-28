"use client";

/**
 * 사용자 정의 전략 빌더 + 내 전략 리스트 + 랭킹 lookup 카드.
 *
 * 좌: base 탭 (RSI/Stoch/GC) → 슬라이더로 파라미터 조절 → AND/OR 결합 토글 → 추가
 * 우: 내 전략 리스트 (localStorage) — 각 카드에 grid lookup 결과 (샤프/수익률/MDD/α)
 *
 * 그리드 후보값에만 스냅. 결합은 서로 다른 base 페어, default params 페어 only.
 */

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  BASE_STRATEGY_KEYS,
  MAX_CUSTOM_STRATEGIES,
  STRATEGY_SPECS,
  type BaseStrategyKey,
  type ComboLogic,
  type CustomStrategyDef,
  type SingleStrategySpec,
} from "@/lib/strategy-tuning/spec";
import {
  customKey,
  describeDef,
  normalizeSingle,
  snapToGrid,
} from "@/lib/strategy-tuning/lookup";
import {
  addCustomStrategy,
  removeCustomStrategy,
  useCustomStrategies,
} from "@/lib/strategy-tuning/store";
import type { GridRanking } from "@/lib/strategy-tuning/grid-data";

type Props = {
  /** 페이지 server component가 inject. 28개 entry. */
  rankings: Record<string, GridRanking>;
};

function pct(n: number, frac = 1): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n * 100).toFixed(frac)}%`;
}
function num(n: number, frac = 2): string {
  return n.toFixed(frac);
}

function defaultSingle(base: BaseStrategyKey): SingleStrategySpec {
  const spec = STRATEGY_SPECS[base];
  const params: Record<string, number> = {};
  for (const [n, p] of Object.entries(spec.params)) {
    params[n] = p.default;
  }
  return { base, params };
}

export function CustomBuilder({ rankings }: Props) {
  const customs = useCustomStrategies();
  const [activeBase, setActiveBase] = useState<BaseStrategyKey>("rsi_reversal");
  const [singleSpec, setSingleSpec] = useState<SingleStrategySpec>(() =>
    defaultSingle("rsi_reversal"),
  );
  const [comboMode, setComboMode] = useState<{ on: boolean; logic: ComboLogic }>({
    on: false,
    logic: "AND",
  });
  const [comboBase, setComboBase] = useState<BaseStrategyKey>("stochastic");
  const [name, setName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const slotsRemaining = MAX_CUSTOM_STRATEGIES - customs.length;
  const canAdd = slotsRemaining > 0;

  // base 탭 변경 시 spec 리셋
  function selectBase(b: BaseStrategyKey) {
    setActiveBase(b);
    setSingleSpec(defaultSingle(b));
    if (comboMode.on && comboBase === b) {
      // combo 짝 base가 새 active와 같아지면 다른 base로 자동 변경
      const other = BASE_STRATEGY_KEYS.find((x) => x !== b);
      if (other) setComboBase(other);
    }
  }

  function setParam(p: string, v: number) {
    const baseSpec = STRATEGY_SPECS[activeBase].params[p];
    if (!baseSpec) return;
    const snapped = snapToGrid(baseSpec, v);
    setSingleSpec((s) => ({ ...s, params: { ...s.params, [p]: snapped } }));
  }

  // 결합 후보 base는 default params만 사용 (사전계산 그리드 제약)
  const previewDef: CustomStrategyDef = useMemo(() => {
    const single = normalizeSingle(singleSpec);
    if (!comboMode.on) return { kind: "single", spec: single };
    const b = defaultSingle(comboBase);
    return { kind: "combo", logic: comboMode.logic, a: single, b };
  }, [singleSpec, comboMode, comboBase]);

  // 결합 시 a 파라미터를 default로 강제 (그리드 제약). 단일 시 자유.
  const enforceDefaultForCombo = comboMode.on;
  const previewKey = customKey(previewDef);
  const previewRanking = rankings[previewKey] ?? null;
  const previewExists = customs.some((c) => customKey(c.def) === previewKey);

  function handleAdd() {
    if (!canAdd) {
      setFeedback("최대 3개까지만 추가 가능합니다.");
      return;
    }
    const def: CustomStrategyDef = enforceDefaultForCombo
      ? {
          kind: "combo",
          logic: comboMode.logic,
          a: defaultSingle(activeBase),
          b: defaultSingle(comboBase),
        }
      : { kind: "single", spec: singleSpec };
    const r = addCustomStrategy(def, name);
    if (!r.ok) {
      setFeedback(
        r.reason === "max_reached"
          ? "최대 3개까지만 추가 가능합니다."
          : "이미 동일한 조합의 전략이 있습니다.",
      );
      return;
    }
    setFeedback(`✓ "${r.strategy.name}" 추가됨`);
    setName("");
  }

  return (
    <div className="custom-builder-grid">
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">CST</span>내 전략 만들기
          </div>
          <div className="card-meta">
            슬롯 {customs.length}/{MAX_CUSTOM_STRATEGIES} · 서비스 자원
            제한으로 최대 3개까지만 추가 가능
          </div>
        </div>

        <div className="builder-tabs">
          {BASE_STRATEGY_KEYS.map((b) => (
            <button
              key={b}
              type="button"
              className={`builder-tab${activeBase === b ? " is-active" : ""}`}
              onClick={() => selectBase(b)}
            >
              {STRATEGY_SPECS[b].label}
            </button>
          ))}
        </div>

        <div className="builder-hint muted">
          {STRATEGY_SPECS[activeBase].description}
          <br />
          <span className="dim">{STRATEGY_SPECS[activeBase].conditionHint}</span>
        </div>

        <div className="builder-sliders">
          {Object.entries(STRATEGY_SPECS[activeBase].params).map(([pname, pspec]) => {
            const cur = singleSpec.params[pname];
            return (
              <div className="slider-row" key={pname}>
                <div className="slider-label">
                  <span>{pspec.label}</span>
                  <span className="num slider-value">
                    {cur}
                    {pspec.unit ? pspec.unit : ""}
                  </span>
                </div>
                <input
                  type="range"
                  className="slider"
                  min={pspec.values[0]}
                  max={pspec.values[pspec.values.length - 1]}
                  step={1}
                  value={cur}
                  onChange={(e) => setParam(pname, Number(e.target.value))}
                  disabled={enforceDefaultForCombo}
                />
                <div className="slider-ticks">
                  {pspec.values.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`slider-tick${cur === v ? " is-active" : ""}`}
                      onClick={() => setParam(pname, v)}
                      disabled={enforceDefaultForCombo}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="combo-row">
          <label className="combo-toggle">
            <input
              type="checkbox"
              checked={comboMode.on}
              onChange={(e) =>
                setComboMode((c) => ({ ...c, on: e.target.checked }))
              }
            />
            <span>다른 전략과 결합 (AND/OR)</span>
          </label>
          {comboMode.on && (
            <div className="combo-controls">
              <select
                className="combo-base-select"
                value={comboBase}
                onChange={(e) => setComboBase(e.target.value as BaseStrategyKey)}
              >
                {BASE_STRATEGY_KEYS.filter((b) => b !== activeBase).map((b) => (
                  <option key={b} value={b}>
                    {STRATEGY_SPECS[b].label} (default)
                  </option>
                ))}
              </select>
              <div className="combo-logic-toggle">
                {(["AND", "OR"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={`combo-logic-btn${comboMode.logic === l ? " is-active" : ""}`}
                    onClick={() => setComboMode((c) => ({ ...c, logic: l }))}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <span className="muted dim">
                결합 시 두 전략 모두 default 파라미터로 사전 계산됨
              </span>
            </div>
          )}
        </div>

        <div className="builder-preview">
          <div className="preview-label dim">미리보기</div>
          <div className="preview-name">{describeDef(previewDef)}</div>
          {previewRanking && previewRanking.count > 0 ? (
            <div className="preview-metrics">
              <span>
                샤프 <span className="num">{num(previewRanking.avg_sharpe ?? 0)}</span>
              </span>
              <span>
                수익률{" "}
                <span
                  className={`num ${(previewRanking.avg_return ?? 0) > 0 ? "pos" : "neg"}`}
                >
                  {pct(previewRanking.avg_return ?? 0)}
                </span>
              </span>
              <span>
                MDD <span className="num neg">{pct(previewRanking.avg_mdd ?? 0)}</span>
              </span>
              <span>
                α{" "}
                <span
                  className={`num ${(previewRanking.avg_alpha ?? 0) > 0 ? "pos" : "neg"}`}
                >
                  {pct(previewRanking.avg_alpha ?? 0)}
                </span>
              </span>
            </div>
          ) : (
            <div className="muted">사전 계산 결과 없음 (그리드 외 조합)</div>
          )}
          {previewExists && (
            <div className="preview-warn dim">이미 추가된 전략입니다.</div>
          )}
        </div>

        <div className="builder-add-row">
          <input
            type="text"
            className="custom-name-input"
            placeholder="전략 이름 (선택)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
          />
          <button
            type="button"
            className="btn-add-custom"
            onClick={handleAdd}
            disabled={!canAdd || previewExists}
          >
            + 내 전략에 추가
          </button>
        </div>
        {feedback && <div className="builder-feedback dim">{feedback}</div>}
      </section>

      <CustomList rankings={rankings} />
    </div>
  );
}

function CustomList({ rankings }: { rankings: Record<string, GridRanking> }) {
  const customs = useCustomStrategies();
  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">MY</span>내 전략
        </div>
        <div className="card-meta">{customs.length}개 보유</div>
      </div>
      {customs.length === 0 ? (
        <div className="muted">
          좌측 빌더에서 파라미터를 조절해 첫 전략을 추가해보세요.
        </div>
      ) : (
        <div className="custom-list">
          {customs.map((c) => {
            const k = customKey(c.def);
            const r = rankings[k] ?? null;
            return (
              <div className="custom-item" key={c.id}>
                <div className="custom-item-head">
                  <span className="custom-item-name">{c.name}</span>
                  <button
                    type="button"
                    className="custom-item-remove"
                    onClick={() => removeCustomStrategy(c.id)}
                    aria-label="제거"
                  >
                    ×
                  </button>
                </div>
                <div className="custom-item-def dim">{describeDef(c.def)}</div>
                {r && r.count > 0 ? (
                  <div className="custom-item-metrics">
                    <span>
                      샤프 <span className="num">{num(r.avg_sharpe ?? 0)}</span>
                    </span>
                    <span>
                      수익률{" "}
                      <span
                        className={`num ${(r.avg_return ?? 0) > 0 ? "pos" : "neg"}`}
                      >
                        {pct(r.avg_return ?? 0)}
                      </span>
                    </span>
                    <span>
                      MDD <span className="num neg">{pct(r.avg_mdd ?? 0)}</span>
                    </span>
                    <span>
                      α{" "}
                      <span
                        className={`num ${(r.avg_alpha ?? 0) > 0 ? "pos" : "neg"}`}
                      >
                        {pct(r.avg_alpha ?? 0)}
                      </span>
                    </span>
                  </div>
                ) : (
                  <div className="muted">결과 없음</div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div className="custom-list-hint dim">
        추가된 전략은{" "}
        <Link href="/backtesting" className="link-underline">
          백테스팅
        </Link>{" "}
        메뉴에서 종목·기간·자본을 직접 입력해 테스트해볼 수 있습니다.
      </div>
    </section>
  );
}
