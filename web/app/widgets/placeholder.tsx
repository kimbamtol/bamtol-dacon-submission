/**
 * Placeholder 페이지 — 사이드바에서 disabled 항목을 클릭했을 때 표시.
 *
 * "준비 중" 메시지 + 검색바 자연어 대안 안내. 빈 화면 X.
 */

import Link from "next/link";

export function PlaceholderPage({
  title,
  subtitle,
  hint,
}: {
  title: string;
  subtitle: string;
  hint: string;
}) {
  return (
    <main className="dashboard placeholder-page">
      <section className="card placeholder-card">
        <div className="card-header">
          <div className="card-title">
            <span className="widget-id">·</span>{title}
          </div>
          <div className="card-meta">다음 업데이트 예정</div>
        </div>
        <div className="placeholder-body">
          <p className="lead">{subtitle}</p>
          <p className="muted">{hint}</p>
          <Link className="placeholder-cta" href="/market">
            ← 시장 개요로 돌아가기
          </Link>
        </div>
      </section>
      <div className="footer-note">
        본 정보는 투자 자문이 아닙니다.
      </div>
    </main>
  );
}
