import type { Metadata } from "next";
import { Suspense } from "react";
import AppShell from "@/components/AppShell";
import "./globals.css";
import "./ui-v7a.css";
import { LoadingSkeleton } from "@/components/UiState";

export const metadata: Metadata = {
  title: "Voice AI | Call Intelligence",
  description: "Nền tảng phân tích và quản lý cuộc gọi bằng AI",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <Suspense fallback={<main className="v7-auth-loading"><LoadingSkeleton label="Đang tải không gian làm việc…" /></main>}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
