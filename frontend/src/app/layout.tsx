import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "PSX Analyzer", template: "%s · PSX Analyzer" },
  description: "Valuation, fundamentals and announcement analysis for Pakistan Stock Exchange companies.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 sm:gap-6 py-3">
            <Link href="/" aria-label="PSX Analyzer home" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-emerald-600 text-xs font-bold text-white">PSX</span>
              <span className="hidden sm:inline">Analyzer</span>
            </Link>
            <SearchBox />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-zinc-200 bg-white">
          <p className="mx-auto max-w-7xl px-4 py-4 text-xs leading-relaxed text-zinc-500">
            For information and education only, not investment advice. Prices and financials come from the PSX
            Data Portal and may be delayed. Fair values are estimates that depend on the assumptions shown on each
            stock page. Do your own research before you invest.
          </p>
        </footer>
      </body>
    </html>
  );
}
