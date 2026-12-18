"use client";

import Link from "next/link";
import { useRef } from "react";
import { NAV } from "./NavLinks";

/** On narrow screens the links live in this menu. */
export default function MobileNav() {
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover();
  return (
    <div className="shrink-0 md:hidden">
      <button type="button" popoverTarget="nav-menu" aria-label="Menu" className="grid h-10 w-10 cursor-pointer place-items-center rounded-full text-ink hover:bg-sand">
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M4 8h16M4 16h16" /></svg>
      </button>
      <nav id="nav-menu" ref={menu} popover="auto" aria-label="Main"
        className="fixed inset-auto right-3 top-16 m-0 w-64 rounded-2xl border border-line bg-surface p-2 text-ink shadow-[0_20px_50px_-20px_rgba(28,25,23,0.35)]">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} onClick={close} className="block rounded-xl px-4 py-3 font-display text-lg hover:bg-canvas">{n.label}</Link>
        ))}
      </nav>
    </div>
  );
}
