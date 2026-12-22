"use client";

import { useRef, useSyncExternalStore } from "react";
import { canPromptInstall, isIos, onPwaChange, promptInstall, standalone, track } from "@/lib/pwa";
import Sheet, { type SheetHandle } from "./Sheet";

type Mode = "none" | "prompt" | "ios";

/** Android (and desktop Chrome) when the browser offers to install; iPhone in Safari; otherwise nothing. */
function mode(): Mode {
  if (standalone()) return "none";
  if (canPromptInstall()) return "prompt";
  return isIos() ? "ios" : "none";
}

const Share = () => (
  <svg aria-label="Share" viewBox="0 0 20 20" className="inline h-5 w-5 align-[-4px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 2.5v10M6.5 6 10 2.5 13.5 6" /><path d="M6 9H5a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-1" />
  </svg>
);

/** "Install the app": Android's own prompt, or the iPhone steps. Hidden in the installed app and where it can't be done. */
export default function InstallButton({ variant = "button", label = "Install the app" }: { variant?: "button" | "link"; label?: string }) {
  const m = useSyncExternalStore(onPwaChange, mode, () => "none" as Mode);
  const sheet = useRef<SheetHandle>(null);
  if (m === "none") return null;

  const look = variant === "link"
    ? "cursor-pointer text-left hover:text-canvas"
    : "inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-canvas";
  return (
    <>
      <button type="button" className={look}
        onClick={() => { if (m === "prompt") promptInstall(); else { track("install_prompt"); sheet.current?.open(); } }}>
        {label}
      </button>
      {m === "ios" && (
        <Sheet ref={sheet} title="Add Fairlight to your home screen">
          <ol className="list-decimal space-y-3 pl-5 leading-relaxed text-ink-soft">
            <li>Open this page in <strong className="text-ink">Safari</strong>.</li>
            <li>Tap <Share /> <strong className="text-ink">Share</strong> at the bottom of the screen (at the top on iPad).</li>
            <li>Scroll down and tap <strong className="text-ink">Add to Home Screen</strong>, then <strong className="text-ink">Add</strong>.</li>
          </ol>
          <p className="mt-5 text-sm leading-relaxed text-muted">It opens like an app, and on iPhone it&apos;s how you get sale and price drop notifications.</p>
        </Sheet>
      )}
    </>
  );
}
