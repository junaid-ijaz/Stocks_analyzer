import type { Metadata, Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import AccountMenu from "@/components/AccountMenu";
import Analytics from "@/components/Analytics";
import Track from "@/components/Track";
import Pwa from "@/components/Pwa";
import InstallButton from "@/components/InstallButton";
import MobileNav from "@/components/MobileNav";
import NavLinks from "@/components/NavLinks";
import JsonLd from "@/components/JsonLd";
import { SITE_URL } from "@/lib/seo";
import { TOPICS } from "@/lib/topics";
import ScrollToTop from "@/components/ScrollToTop";
import "./globals.css";
import SuggestBrand from "@/components/SuggestBrand";
import AdSense from "@/components/AdSense";
import ConsentBanner, { CookieSettingsLink } from "@/components/ConsentBanner";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://fairlightvalue.com"),
  title: { default: "Fairlight Value: sales in Pakistan, right now", template: "%s · Fairlight Value" },
  description: "Which brands in Pakistan are on sale right now, how big the discounts really are, and the best deals. Checked every few hours.",
  applicationName: "Fairlight Value",
  // Opened from the iPhone home screen: full screen, with the name under its icon.
  appleWebApp: { capable: true, title: "Fairlight", statusBarStyle: "default" },
  openGraph: { siteName: "Fairlight Value", type: "website", locale: "en_PK" },
  twitter: { card: "summary_large_image" },
  // Search Console and Bing Webmaster Tools: set the code each gives you before building, to prove the site is yours.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
};

export const viewport: Viewport = { themeColor: "#faf7f2" };

/** Who runs the site and what it is, for search engines. */
const SITE_LD = [
  { "@type": "WebSite", name: "Fairlight Value", url: SITE_URL, inLanguage: "en-PK" },
  { "@type": "Organization", name: "Fairlight Value", url: SITE_URL, logo: `${SITE_URL}/icon.svg` },
];

/** The wordmark: the name in the serif, "Value" in small spaced capitals. */
function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-baseline gap-2 whitespace-nowrap">
      <span className={`font-display text-[1.6rem] font-medium leading-none tracking-tight ${light ? "text-canvas" : "text-ink"}`}>Fairlight</span>
      <span className={`text-[0.62rem] font-semibold uppercase tracking-[0.32em] ${light ? "text-gold" : "text-gold"}`}>Value</span>
    </span>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        <JsonLd data={SITE_LD} />
        <Suspense fallback={null}><ScrollToTop /><Analytics /><Track /><Pwa /><AdSense /><ConsentBanner /></Suspense>
        <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-5 sm:px-8">
            <Link href="/" aria-label="Fairlight Value home"><Wordmark /></Link>
            <div className="flex items-center gap-3 md:gap-8">
              <NavLinks />
              <Suspense fallback={<span className="h-9 w-9" />}><AccountMenu /></Suspense>
              <MobileNav />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-5 pb-20 pt-8 sm:px-8 sm:pt-12">{children}</main>
        <footer className="bg-ink text-canvas/70">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr]">
            <div className="space-y-4">
              <Wordmark light />
              <p className="max-w-md text-sm leading-relaxed">
                Every sale worth knowing about, from Pakistan&apos;s favourite brands. We read each brand&apos;s own online shop every
                few hours and show you the real discounts, not the banner.
              </p>
            </div>
            <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-3 text-sm md:justify-self-end">
              <div className="flex flex-col gap-3">
                <Link href="/" className="hover:text-canvas">On sale now</Link>
                <Link href="/deals" className="hover:text-canvas">Best deals</Link>
                <Link href="/brands" className="hover:text-canvas">All brands A–Z</Link>
                <Link href="/guides" className="hover:text-canvas">Sale guides</Link>
                <SuggestBrand variant="link" />
                <InstallButton variant="link" label="Get the app" />
                <Link href="/about" className="hover:text-canvas">About</Link>
                <Link href="/privacy" className="hover:text-canvas">Privacy</Link>
                <CookieSettingsLink />
              </div>
              <div className="flex flex-col gap-3">
                {TOPICS.map((t) => <Link key={t.key} href={`/sale/${t.key}`} className="hover:text-canvas">{t.label}</Link>)}
              </div>
            </nav>
          </div>
          <div className="border-t border-canvas/10">
            <p className="mx-auto max-w-7xl px-5 py-6 text-xs leading-relaxed text-canvas/50 sm:px-8">
              Prices can change at any time: check the brand&apos;s site before you buy. Fairlight Value is independent and not
              connected to any brand; brand names belong to their owners. We use Google Analytics to count visits. © Fairlight Value
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
