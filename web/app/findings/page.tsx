/**
 * /findings — /market?tab=kr 로 redirect.
 *
 * 발견 로그 전용 페이지는 사이드바에서 제거되었고, W0 "오늘의 발견" 위젯이
 * /market 한국 탭에서 동일 컨셉을 정상 동작으로 커버. 직접 URL 접근 시 리다이렉트.
 */

import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function FindingsRedirect() {
  redirect("/market?tab=kr");
}
