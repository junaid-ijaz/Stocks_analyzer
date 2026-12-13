"use client";

import Link from "next/link";
import { useRef } from "react";

const LINKS = [
  { href: "/dividends", label: "Dividend planner" },
  { href: "/portfolio", label: "Portfolio check-up" },
  { href: "/watchlist", label: "Watchlist and alerts" },
];

/** On narrow screens the header has no room for every link, so they live in this menu. */
export default function MobileNav() {
  const menu = useRef<HTMLDivElement>(null);
  return (
    <div className="shrink-0 lg:hidden">
      <button type="button" popoverTarget="nav-menu" aria-label="Menu" className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100">
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <nav id="nav-menu" ref={menu} popover="auto" className="fixed inset-auto right-3 top-15 m-0 w-60 rounded-xl border border-zinc-200 bg-white p-0 py-1 text-sm text-zinc-900 shadow-xl">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} onClick={() => menu.current?.hidePopover()} className="block px-4 py-2.5 hover:bg-zinc-50">{l.label}</Link>
        ))}
      </nav>
    </div>
  );
}
