"use client";

import Link from "next/link";
import { useRef } from "react";
import { TOOLS } from "@/lib/tools";
import ToolIcon from "./ToolIcon";

/** Header "Tools" dropdown, on wider screens (phones use the menu in MobileNav). */
export default function ToolsMenu() {
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover();
  return (
    <div className="hidden shrink-0 md:block">
      <button type="button" popoverTarget="tools-menu" className="flex cursor-pointer items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
        Tools
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 8 4 4 4-4" /></svg>
      </button>
      <nav id="tools-menu" ref={menu} popover="auto" aria-label="Tools"
        className="fixed inset-auto right-3 top-15 m-0 w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border border-zinc-200 bg-white p-2 text-sm text-zinc-900 shadow-xl">
        <ToolLinks onPick={close} />
        <Link href="/tools" onClick={close} className="mt-1 block border-t border-zinc-100 px-3 pt-2.5 pb-1.5 font-medium text-emerald-700 hover:text-emerald-800">All tools →</Link>
      </nav>
    </div>
  );
}

/** The tools as rich links: icon, name and what it does. */
export function ToolLinks({ onPick }: { onPick?: () => void }) {
  return (
    <ul>
      {TOOLS.map((t) => (
        <li key={t.href}>
          <Link href={t.href} onClick={onPick} className="flex gap-3 rounded-lg px-3 py-2.5 hover:bg-zinc-50">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><ToolIcon name={t.icon} /></span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 font-medium">{t.name}{t.isNew && <NewMark />}</span>
              <span className="block text-xs leading-snug text-zinc-500">{t.blurb}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function NewMark() {
  return <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">New</span>;
}
