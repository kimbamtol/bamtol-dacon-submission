import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ADR-007 Phase A — 백테스트 사전 계산 결과(JSON, 19MB)는
  // server runtime에서 fs.readFileSync로 동적으로 읽는다. Next.js의 outputFileTracing이
  // 정적 분석으로 잡지 못하므로 명시적으로 포함시킨다.
  outputFileTracingIncludes: {
    "/*": ["lib/backtest/results.json", "lib/backtest/grid.json"],
  },
};

export default nextConfig;
