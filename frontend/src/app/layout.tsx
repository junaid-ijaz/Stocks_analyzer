import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import Analytics from "@/components/Analytics";
import MobileNav from "@/components/MobileNav";
import ToolsMenu from "@/components/ToolsMenu";
import JsonLd from "@/components/JsonLd";
import { SITE_URL } from "@/lib/seo";
import { TOOLS } from "@/lib/tools";
import ScrollToTop from "@/components/ScrollToTop";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://fairlightvalue.com"),
  title: { default: "Fairlight Value: sales in Pakistan, right now", template: "%s · Fairlight Value" },
  description: "Which brands in Pakistan are on sale right now, how big the discounts really are, and the best deals. Checked every few hours.",
  applicationName: "Fairlight Value",
  openGraph: { siteName: "Fairlight Value", type: "website", locale: "en_PK" },
  twitter: { card: "summary_large_image" },
  // Search Console and Bing Webmaster Tools: set the code each gives you before building, to prove the site is yours.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
};

/** Who runs the site and what it is, for search engines. */
const SITE_LD = [
  { "@type": "WebSite", name: "Fairlight Value", url: SITE_URL, inLanguage: "en-PK" },
  { "@type": "Organization", name: "Fairlight Value", url: SITE_URL, logo: `${SITE_URL}/icon.svg` },
];

/** A rising light over a horizon: good value, seen clearly. */
function Logo() {
  return (
    <span className="grid h-7 w-7 place-items-center rounded-md bg-emerald-600 text-white" aria-hidden>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 18h16M7.5 18a4.5 4.5 0 0 1 9 0M12 6.5v2.5M6.3 9.8l1.6 1.6M17.7 9.8l-1.6 1.6" />
      </svg>
    </span>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        <JsonLd data={SITE_LD} />
        <Suspense fallback={null}><ScrollToTop /><Analytics /></Suspense>
        <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 sm:gap-6 py-3">
            <Link href="/" aria-label="Fairlight Value home" className="flex shrink-0 items-center gap-2 tracking-tight">
              <Logo />
              <span className="hidden whitespace-nowrap sm:inline"><span className="font-semibold">Fairlight</span> <span className="font-normal text-zinc-500">Value</span></span>
            </Link>
            <nav aria-label="Sales" className="hidden flex-1 items-center gap-1 text-sm font-medium md:flex">
              <Link href="/" className="rounded-lg px-3 py-2 text-zinc-700 hover:bg-zinc-100">Sales right now</Link>
              <Link href="/deals" className="rounded-lg px-3 py-2 text-zinc-700 hover:bg-zinc-100">Best deals</Link>
            </nav>
            <div className="flex-1 md:hidden" />
            <ToolsMenu />
            <MobileNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-zinc-200 bg-white">
          <nav aria-label="Site" className="mx-auto flex max-w-7xl flex-wrap gap-x-5 gap-y-1 px-4 pt-4 text-sm">
            <Link href="/" className="text-zinc-700 hover:text-emerald-700">Sales right now</Link>
            <Link href="/deals" className="text-zinc-700 hover:text-emerald-700">Best deals</Link>
            {TOOLS.map((t) => <Link key={t.href} href={t.href} className="text-zinc-700 hover:text-emerald-700">{t.name}</Link>)}
          </nav>
          <p className="mx-auto max-w-7xl px-4 py-4 text-xs leading-relaxed text-zinc-500">
            Prices and discounts come from each brand&apos;s own online shop, checked every few hours, and can change at any time:
            check the brand&apos;s site before you buy. Fairlight Value is independent and not connected to any brand; brand names
            belong to their owners. Calculators give estimates. We use Google Analytics to count visits.
            <span className="mt-1 block">© Fairlight Value</span>
          </p>
        </footer>
      </body>
    </html>
  );
}
