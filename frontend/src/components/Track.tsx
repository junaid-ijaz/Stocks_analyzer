"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { onChoiceChange } from "@/lib/consent";
import { allowed } from "./Analytics";

const VISITOR = "fv_visitor";
const VISIT = "fv_visit";
const VISIT_ENDS = 30 * 60 * 1000; // a visit ends after 30 minutes without a new page

const newId = () => crypto.randomUUID().replace(/-/g, "");

/** This browser's random id, when counting is allowed and storage works: app events (lib/pwa.ts) are sent with it. */
export function visitorId(): string | null {
  if (!allowed()) return null;
  try {
    let visitor = localStorage.getItem(VISITOR);
    if (!visitor) localStorage.setItem(VISITOR, (visitor = newId()));
    return visitor;
  } catch {
    return null;
  }
}

/** Opened from the installed app (home screen), not a browser tab. */
export function standalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** A random id for this browser, and one for this visit (shared across its tabs). Null when storage is blocked. */
function ids(): { visitor: string; session: string; fresh: boolean } | null {
  try {
    let visitor = localStorage.getItem(VISITOR);
    if (!visitor) localStorage.setItem(VISITOR, (visitor = newId()));
    const saved = JSON.parse(localStorage.getItem(VISIT) ?? "null") as { id: string; last: number } | null;
    const fresh = !saved || Date.now() - saved.last > VISIT_ENDS;
    const session = fresh ? newId() : saved.id;
    localStorage.setItem(VISIT, JSON.stringify({ id: session, last: Date.now() }));
    return { visitor, session, fresh };
  } catch {
    return null;
  }
}

/** Saying no to analytics also forgets our ids. */
function forget() {
  try {
    localStorage.removeItem(VISITOR);
    localStorage.removeItem(VISIT);
  } catch {}
}

let lastPath: string | null = null;

/**
 * Our own count of visits, for the admin page: each page someone opens, and the site they came from.
 * It follows the same cookie choice as Google Analytics, and sends random ids only: never a name or email.
 */
export default function Track() {
  const on = useSyncExternalStore(onChoiceChange, allowed, () => false);
  const pathname = usePathname();

  useEffect(() => {
    if (!on) {
      if (lastPath !== null) forget();
      return;
    }
    if (lastPath === pathname || pathname.startsWith("/admin")) return;
    lastPath = pathname;
    const id = ids();
    if (!id) return;
    // Wait a moment for the new page's title.
    setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("token"); // the "stop this alert" link's token stays private
      const body = JSON.stringify({
        visitor: id.visitor, session: id.session, path: url.pathname + url.search, title: document.title,
        referrer: id.fresh ? document.referrer || null : null, standalone: standalone(),
      });
      if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }))) {
        fetch("/api/track", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
      }
    }, 300);
  }, [on, pathname]);

  return null;
}
