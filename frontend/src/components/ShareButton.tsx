"use client";

import { useState } from "react";

/** Shares a link with the phone's share sheet (WhatsApp and the rest), or copies it on a computer. */
export default function ShareButton({ path, title, text, label = "Share", className = "" }: {
  path: string; title: string; text: string; label?: string; className?: string;
}) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = new URL(path, location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return; // closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      prompt("Copy this link:", url);
    }
  }
  return (
    <button type="button" onClick={share} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-700 hover:border-emerald-500 hover:text-emerald-700 ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" />
      </svg>
      <span aria-live="polite">{copied ? "Link copied" : label}</span>
    </button>
  );
}
