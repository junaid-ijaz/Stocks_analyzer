"use client";

import { useRef, useState } from "react";
import Sheet, { type SheetHandle } from "./Sheet";

const ShareIcon = () => (
  <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 12.5V3.5m0 0L6.75 6.75M10 3.5l3.25 3.25" /><path d="M6.5 9.5H5.25a1 1 0 0 0-1 1v5.25a1 1 0 0 0 1 1h9.5a1 1 0 0 0 1-1V10.5a1 1 0 0 0-1-1H13.5" />
  </svg>
);

/** Where to share, WhatsApp first: it's how most people in Pakistan pass a link on. */
const PLACES: { key: string; label: string; href: (url: string, text: string) => string; icon: React.ReactNode }[] = [
  {
    key: "whatsapp", label: "WhatsApp",
    href: (url, text) => `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`,
    icon: <path d="M10 2.5a7.5 7.5 0 0 0-6.5 11.2L2.5 17.5l3.9-1A7.5 7.5 0 1 0 10 2.5Zm-2.6 4.2c.2 0 .4 0 .5.4l.6 1.4c0 .2 0 .3-.1.5l-.4.5c-.1.1-.2.3 0 .5.4.7 1 1.4 1.7 1.8.2.2.4.1.5 0l.5-.6c.1-.2.3-.2.5-.1l1.4.7c.2 0 .3.2.3.4 0 .5-.4 1.2-1 1.4-.6.2-1.3.2-2.7-.4a7 7 0 0 1-2.8-2.6c-.4-.6-.7-1.3-.7-2 0-.7.4-1.2.6-1.4.2-.2.4-.3.6-.3Z" />,
  },
  {
    key: "facebook", label: "Facebook",
    href: (url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    icon: <path d="M11.2 17.5v-6.2h2.1l.3-2.5h-2.4V7.3c0-.7.2-1.2 1.2-1.2h1.3V3.9a17 17 0 0 0-1.9-.1c-1.9 0-3.2 1.1-3.2 3.3v1.8H6.5v2.5h2.1v6.2h2.6Z" />,
  },
  {
    key: "x", label: "X",
    href: (url, text) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
    icon: <path d="M14.3 3.5h2.4l-5.2 6 6.1 8h-4.8l-3.7-4.9-4.3 4.9H2.4l5.6-6.4-5.9-7.6H7l3.4 4.5 3.9-4.5Zm-.8 12.6h1.3L6.5 4.8H5.1l8.4 11.3Z" />,
  },
  {
    key: "telegram", label: "Telegram",
    href: (url, text) => `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
    icon: <path d="M16.9 3.6 2.8 9c-.9.4-.9.9-.2 1.1l3.6 1.1 1.4 4.3c.2.5.3.6.7.6.3 0 .5-.1.7-.3l1.7-1.7 3.6 2.7c.7.4 1.1.2 1.3-.6l2.4-11.2c.2-1-.4-1.4-1.1-1.2ZM7.4 11l7.1-4.5c.3-.2.6-.1.4.1l-5.9 5.4-.2 2.6L7.4 11Z" />,
  },
];

/** Counted in Google Analytics, when someone has allowed it, so we can see what gets shared. */
function track(method: string, type: string, id: string) {
  const g = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  g?.("event", "share", { method, content_type: type, item_id: id });
}

/**
 * "Share": the phone's own share menu where there is one (WhatsApp, Instagram, Messages…), and
 * otherwise a sheet with WhatsApp, Facebook, X, Telegram and copy link. Shares this site's page.
 */
export default function ShareButton({ path, title, text, type, variant = "solid" }: {
  /** The page to share, from the site's root: /brands/gul-ahmed. */
  path: string;
  /** What the sheet calls it: "the Gul Ahmed sale". */
  title: React.ReactNode;
  /** The message that goes with the link. */
  text: string;
  /** For analytics: "brand" or "product". */
  type: "brand" | "product";
  variant?: "solid" | "quiet";
}) {
  const sheet = useRef<SheetHandle>(null);
  const [copied, setCopied] = useState(false);
  // The site's address, known only in the browser: filled in when they press Share, before the sheet opens.
  const [origin, setOrigin] = useState("");
  const url = () => `${window.location.origin}${path}`;

  async function share() {
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: text, text, url: url() });
        track("native", type, path);
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // they closed the menu
      }
    }
    setCopied(false);
    setOrigin(window.location.origin);
    sheet.current?.open();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
    } catch {
      window.prompt("Copy this link", url()); // no clipboard (an old browser, or not https): let them copy it by hand
      return;
    }
    setCopied(true);
    track("copy", type, path);
  }

  const look = variant === "quiet"
    ? "rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink-soft hover:border-ink/40"
    : "rounded-full border border-ink px-6 py-3.5 text-sm font-medium text-ink hover:bg-ink hover:text-canvas";

  return (
    <>
      <button type="button" onClick={share} className={`inline-flex cursor-pointer items-center gap-2 transition-colors ${look}`}>
        <ShareIcon /> Share
      </button>

      <Sheet ref={sheet} title={<>Share {title}</>}>
        <div className="space-y-5">
          <ul className="grid grid-cols-2 gap-2.5">
            {PLACES.map((p) => (
              <li key={p.key}>
                <a href={p.href(`${origin}${path}`, text)} target="_blank" rel="noopener noreferrer"
                  onClick={() => { track(p.key, type, path); sheet.current?.close(); }}
                  className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3 text-sm text-ink transition-colors hover:border-ink hover:bg-sand">
                  <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="currentColor">{p.icon}</svg>
                  {p.label}
                </a>
              </li>
            ))}
          </ul>
          <button type="button" onClick={copy}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-opacity hover:opacity-90">
            {copied ? "Link copied ✓" : "Copy link"}
          </button>
          <p aria-live="polite" className="sr-only">{copied ? "Link copied" : ""}</p>
        </div>
      </Sheet>
    </>
  );
}
