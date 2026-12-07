"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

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

/** Google's own snippet: it reads what we push here once its script has loaded. */
function gtag(...args: unknown[]): void;
function gtag() {
  const w = window as unknown as { dataLayer?: unknown[] };
  // eslint-disable-next-line prefer-rest-params -- Google's script ignores ordinary arrays
  (w.dataLayer ??= []).push(arguments);
}

function start() {
  gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  gtag("js", new Date());
  gtag("config", ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
}

const never = () => () => {};

/**
 * Google Analytics. Google counts the first page; we count the ones after it, because its automatic
 * counting misses moves between pages in Next.js. Keep "Page changes based on browser history events" off in its settings, so
 * nothing can be counted twice. We never send names, emails or what people own; ads are off.
 */
export default function Analytics() {
  const on = useSyncExternalStore(never, wanted, () => false);
  const pathname = usePathname();

  useEffect(() => {
    if (!on || lastPath === pathname) return;
    const first = lastPath === null;
    lastPath = pathname;
    if (first) return start();
    const here = window.location.href;
    // Wait a moment for the new page's title.
    setTimeout(() => gtag("event", "page_view", { page_location: here, page_title: document.title }), 300);
  }, [on, pathname]);

  return on ? <Script src={`https://www.googletagmanager.com/gtag/js?id=${ID}`} /> : null;
}
