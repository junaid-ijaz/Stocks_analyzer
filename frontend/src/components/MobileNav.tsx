"use client";

import Link from "next/link";
import { useRef } from "react";
import { MARKET_DATA } from "@/lib/features";
import { TOOLS } from "@/lib/tools";
import { NewMark } from "./ToolsMenu";

/** On narrow screens the header has no room for every link, so they live in this menu. */
export default function MobileNav() {
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover();
  const link = "flex items-center gap-2 px-4 py-2.5 hover:bg-zinc-50";
  return (
    <div className="shrink-0 md:hidden">
      <button type="button" popoverTarget="nav-menu" aria-label="Menu" className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100">
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <nav id="nav-menu" ref={menu} popover="auto" className="fixed inset-auto right-3 top-15 m-0 w-64 rounded-xl border border-zinc-200 bg-white p-0 py-1 text-sm text-zinc-900 shadow-xl">
        <div className="px-4 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Tools</div>
        {TOOLS.map((t) => (
          <Link key={t.href} href={t.href} onClick={close} className={link}>{t.name}{t.isNew && <NewMark />}</Link>
        ))}
        <Link href="/tools" onClick={close} className={`${link} text-emerald-700`}>All tools →</Link>
        {MARKET_DATA && (
          <>
            <div className="my-1 border-t border-zinc-100" />
            <Link href="/watchlist" onClick={close} className={link}>Watchlist and alerts</Link>
          </>
        )}
      </nav>
    </div>
  );
}
