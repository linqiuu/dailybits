import type { Metadata } from "next";
import { Suspense } from "react";
import { Providers } from "@/components/providers";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "DailyBits - 每天学一点",
  description: "发现、订阅并持续学习团队里的优质题库、知识卡片与 AI 资讯。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">

        <Providers>
          <div className="app-stage flex min-h-screen flex-col">
            <Suspense fallback={<div className="nav-shell" />}><Header /></Suspense>
            <main className="mx-auto box-border w-full min-w-0 max-w-[1320px] flex-1 px-5 py-7 sm:px-7 lg:px-10 lg:py-9">
              {children}
            </main>
            <Footer />
          </div>
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
