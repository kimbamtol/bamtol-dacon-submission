"use client";

/**
 * /market 한국 탭의 섹터 상관 히트맵 진입점 가이드.
 * - 12개 섹터 칩 — 클릭 시 ?show_corr=<섹터>로 router.push
 * - AI 채팅 자연어 요청 안내 1줄
 *
 * 사용자가 SectorCorrelationCard가 없을 때 자리에 렌더된다.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { SECTORS } from "@/lib/routing/universe";

export function SectorPromptCard() {
  const router = useRouter();
  const searchParams = useSearchParams();

  function openSector(sector: string) {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("show_corr", sector);
    params.set("tab", "kr");
    router.push(`?${params.toString()}`);
  }

  return (
    <section className="card sector-prompt-card">
      <div className="card-header">
        <div className="card-title">
          <span className="widget-id">SCO</span>관련 종목 상관관계
        </div>
        <div className="card-meta dim">
          AI에게 자연어로 요청하거나, 아래 섹터를 직접 클릭하세요
        </div>
      </div>
      <div className="sector-prompt-chips">
        {SECTORS.map((s) => (
          <button
            key={s}
            type="button"
            className="sector-chip"
            onClick={() => openSector(s)}
            aria-label={`${s} 섹터 상관 히트맵 보기`}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="sector-prompt-foot dim">
        같은 섹터 종목 1Y 일수익률 Pearson 상관. 예: <code>"#섹터상관 반도체"</code> 또는 <code>"관련 종목 히트맵 보여줘"</code>
      </div>
    </section>
  );
}
