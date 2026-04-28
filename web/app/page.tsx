/**
 * `/` — ADR-006 피벗으로 `/market`(시장 개요)로 리다이렉트.
 *
 * 옛 종합 대시보드(W0~W6 그리드 + 자연어 검색)는 `/my` (나만의 대시보드)로 강등.
 *
 * `force-dynamic` + `no-store` 헤더로 prerender·CDN 캐시 차단 (Codex 1R Item 1).
 * 정적 prerender 시 cloudflare edge가 307 응답을 캐시하면 후속 변경이 stuck.
 */

import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export default function Home() {
  redirect("/market");
}
