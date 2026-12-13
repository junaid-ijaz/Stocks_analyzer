"use client";

import Link from "next/link";
import { useRef } from "react";
import { fmt } from "@/lib/format";
import { isNew, useAccount } from "./Account";

const MENU = "fixed inset-auto right-3 top-15 m-0 rounded-xl border border-zinc-200 bg-white p-0 text-sm text-zinc-900 shadow-xl";

/** Top right: sign in, or the alert bell and account menu. */
export default function HeaderAccount() {
  const { me, signIn, signOut, markSeen } = useAccount();
  const bell = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  if (!me) return <div className="h-9 w-9 shrink-0" />;
  if (!me.user) return <button type="button" onClick={() => signIn()} className="shrink-0 cursor-pointer rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 sm:px-4">Sign in</button>;

  const reached = me.alerts.filter((a) => a.triggered_at);
  const fresh = reached.filter(isNew).length;
  return (
    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
      <Link href="/watchlist" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 sm:block">Watchlist</Link>
      <button type="button" popoverTarget="alert-menu" aria-label={fresh ? `Alerts, ${fresh} new` : "Alerts"} className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100">
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 0 0 4 0" /></svg>
        {fresh > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">{fresh > 9 ? "9+" : fresh}</span>}
      </button>
      {/* Marked as seen on closing, so new ones stay highlighted while you read. */}
      <div id="alert-menu" ref={bell} popover="auto" onToggle={(e) => e.newState === "closed" && markSeen()} className={`${MENU} w-[min(22rem,calc(100vw-1.5rem))]`}>
        <div className="border-b border-zinc-100 px-4 py-3 font-semibold">Price alerts</div>
        <ul className="max-h-80 overflow-y-auto">
          {reached.slice(0, 10).map((a) => (
            <li key={a.id}>
              <Link href={`/stock/${a.symbol}`} onClick={() => bell.current?.hidePopover()} className={`block px-4 py-3 hover:bg-zinc-50 ${isNew(a) ? "bg-emerald-50" : ""}`}>
                <b className="font-semibold">{a.symbol}</b> {a.direction === "above" ? "rose" : "fell"} to <b className="font-semibold tabular-nums">Rs {fmt(a.triggered_price)}</b>
                <div className="text-xs text-zinc-500">Alert set for Rs {fmt(a.target)} · {when(a.triggered_at!)}</div>
              </Link>
            </li>
          ))}
        </ul>
        {reached.length === 0 && <p className="px-4 py-5 text-zinc-600">No alerts have gone off yet. Open a stock and choose “Set alert”.</p>}
        <Link href="/watchlist" onClick={() => bell.current?.hidePopover()} className="block border-t border-zinc-100 px-4 py-3 font-medium text-emerald-700 hover:bg-zinc-50">Manage alerts</Link>
      </div>

      <button type="button" popoverTarget="account-menu" aria-label="Your account" className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-800 hover:bg-emerald-200">{[...me.user.name][0]?.toUpperCase()}</button>
      <div id="account-menu" ref={menu} popover="auto" className={`${MENU} w-60`}>
        <div className="border-b border-zinc-100 px-4 py-3"><div className="truncate font-semibold">{me.user.name}</div><div className="truncate text-xs text-zinc-500">{me.user.email}</div></div>
        <Link href="/watchlist" onClick={() => menu.current?.hidePopover()} className="block px-4 py-2.5 hover:bg-zinc-50">Watchlist and alerts</Link>
        <Link href="/portfolio" onClick={() => menu.current?.hidePopover()} className="block px-4 py-2.5 hover:bg-zinc-50">Portfolio check-up</Link>
        <button type="button" onClick={() => { menu.current?.hidePopover(); signOut(); }} className="block w-full cursor-pointer px-4 py-2.5 text-left hover:bg-zinc-50">Sign out</button>
      </div>
    </div>
  );
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" });
