/**
 * /backtesting — 라이브 백테스트 (ADR-007 Phase B).
 *
 * 사용자가 만든 커스텀 전략을 임의 종목·기간·자본으로 즉시 테스트한다.
 * 자체 백테스트 엔진 `POST /backtest/run` (port 8000, systemd `dacon-engine.service`)
 * 호출 결과를 받아 baseline (시작일 close 매수→종료일 close 매도, web 측 계산)과
 * 금액 비교 + 가격+마커 차트 + 자본 곡선으로 표시.
 *
 * /strategies (사전 계산 cached)와 역할 분담:
 *   - /strategies: 50종목 × 10 preset × 1Y 사전 결과 비교
 *   - /backtesting: 임의 입력 라이브 평가 (내가 만든 전략 우선)
 */

import { listAdapters } from "@/lib/data/adapters/registry";
import { BacktestingClient, type AssetClassOption } from "./client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BacktestingPage() {
  // 모든 자산군의 universe + 메타를 server에서 한 번에 fetch.
  const adapters = listAdapters();
  const options: AssetClassOption[] = await Promise.all(
    adapters.map(async (a) => {
      const [universe, range] = await Promise.all([
        a.listUniverse(),
        a.getAvailableRange().catch(() => ({ from: null, to: null })),
      ]);
      return {
        id: a.id,
        displayName: a.displayName,
        currency: a.currency,
        currencySymbol: a.currencySymbol,
        feeLabel: a.feeProfile.label,
        disclaimer: a.disclaimer,
        availableFrom: range.from,
        availableTo: range.to,
        codes: universe.map((u) => ({ code: u.code, name: u.name, market: u.market })),
      };
    }),
  );
  return (
    <main className="backtesting-page-grid">
      <BacktestingClient options={options} />
    </main>
  );
}
