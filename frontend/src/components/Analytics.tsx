"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { EUROPE, currentChoice, onChoiceChange, savedChoice, signals } from "@/lib/consent";

// Not secret: it only says which Google Analytics property to count visits in.
const ID = "G-MGEKD55MYZ";
const TEST_KEY = "analytics-test";

/** Visits on your own computer aren't counted, unless you open a page with ?analytics=test. */
function wanted(): boolean {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return true;
  try {
    if (new URLSearchParams(window.location.search).get("analytics") === "test") sessionStorage.setItem(TEST_KEY, "1");
    return sessionStorage.getItem(TEST_KEY) === "1";
  } catch {
    return false;
  }
}

let lastPath: string | null = null;

/** The page's address without secrets: the "stop this alert" link carries a token that must stay private. */
function here(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete("token");
  return url.toString();
}

/** Google's own snippet: it reads what we push here once its script has loaded. */
function gtag(...args: unknown[]): void;
function gtag() {
  const w = window as unknown as { dataLayer?: unknown[] };
  // eslint-disable-next-line prefer-rest-params -- Google's script ignores ordinary arrays
  (w.dataLayer ??= []).push(arguments);
}

function start() {
  (window as unknown as { gtag: typeof gtag }).gtag = gtag; // so a new cookie choice can reach Google
  // In Europe and the UK nothing is allowed until the visitor says so; elsewhere analytics is, and ads once they're on.
  gtag("consent", "default", { ...signals({ analytics: false, ads: false }), region: EUROPE, wait_for_update: 500 });
  gtag("consent", "default", signals({ analytics: true, ads: true }));
  const saved = savedChoice();
  if (saved) gtag("consent", "update", signals(saved));
  gtag("js", new Date());
  gtag("config", ID, { allow_google_signals: false, allow_ad_personalization_signals: false, page_location: here() });
}

/** On when counting is wanted here and the visitor's cookie choice allows it. Our own count (Track.tsx) uses it too. */
export const allowed = () => wanted() && currentChoice().analytics;

/**
 * Google Analytics. Google counts the first page; we count the ones after it, because its automatic
 * counting misses moves between pages in Next.js. Keep "Page changes based on browser history events" off in its settings, so
 * nothing can be counted twice. We never send names, emails or what people own. In Europe and the UK it
 * waits for the visitor's consent (see lib/consent.ts).
 */
export default function Analytics() {
  const on = useSyncExternalStore(onChoiceChange, allowed, () => false);
  const pathname = usePathname();

  useEffect(() => {
    if (!on || lastPath === pathname) return;
    const first = lastPath === null;
    lastPath = pathname;
    if (first) return start();
    const page = here();
    // Wait a moment for the new page's title.
    setTimeout(() => gtag("event", "page_view", { page_location: page, page_title: document.title }), 300);
  }, [on, pathname]);

  return on ? <Script src={`https://www.googletagmanager.com/gtag/js?id=${ID}`} /> : null;
}
