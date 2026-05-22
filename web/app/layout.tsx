import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "./sidebar";
import { GlobalHeader } from "./components/global-header";
import { GuideTour } from "./components/tour/guide-tour";

export const metadata: Metadata = {
  title: "주식하는 밤톨이 — AI 튜터",
  description:
    "한국·미국·코인 통합 차트 + AI 튜터 (Koyfin × TradingView × Gemma 4)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"
          rel="stylesheet"
        />
        <link href="https://rsms.me/inter/inter.css" rel="stylesheet" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <div className="app">
          <Sidebar />
          <div className="main">
            <GlobalHeader />
            {children}
          </div>
        </div>
        <GuideTour />
      </body>
    </html>
  );
}
