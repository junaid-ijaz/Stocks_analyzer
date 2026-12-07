"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Alert, MarketRow } from "@/lib/api";
import { changeColor, fmt, gradeColor, pct } from "@/lib/format";
import { useAccount } from "./Account";
import { ValuationBadge } from "./Badge";
import { when } from "./HeaderAccount";
import { Card } from "./StockCards";
import { AlertButton, StarToggle } from "./WatchButtons";

export default function Watchlist() {
  const { me, signIn } = useAccount();
  if (!me) return <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />;
  if (!me.user) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white px-6 py-16 text-center">
        <h1 className="text-xl font-semibold">Your watchlist</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600">Follow the companies you care about, and get told when one reaches the price you want.</p>
        <button type="button" onClick={() => signIn()} className="mt-6 cursor-pointer rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700">Sign in with Google</button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Your watchlist</h1>
      <Companies symbols={me.watchlist} />
      <Alerts alerts={me.alerts} />
      <Settings />
    </div>
  );
}

function Companies({ symbols }: { symbols: string[] }) {
  const [rows, setRows] = useState<Record<string, MarketRow>>({});
  const [failed, setFailed] = useState(false);
  const wanted = symbols.join(",");

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const load = () =>
      fetch("/api/watchlist", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((list: MarketRow[]) => {
          if (cancelled) return;
          setRows(Object.fromEntries(list.map((r) => [r.symbol, r])));
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [wanted]);

  if (!symbols.length) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
        <p className="font-medium">No companies yet</p>
        <p className="mt-1 text-sm text-zinc-600">Press the star next to any company to add it here. <Link href="/" className="text-emerald-700 underline">See all stocks</Link></p>
      </div>
    );
  }
  return (
    <div className="relative overflow-x-auto rounded-xl border border-zinc-200 bg-white">
      {failed && <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">We couldn&apos;t load the latest prices. We&apos;ll keep trying.</p>}
      <table className="w-full min-w-160 text-sm">
        <thead className="bg-zinc-50 text-xs text-zinc-500"><tr><th className="py-2 pl-12 text-left font-medium">Company</th>{["Price", "Today", "Fair value", "Gap", "Health"].map((h) => <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>)}<th className="px-3 py-2 text-left font-medium">Valuation</th><th className="px-3 py-2"><span className="sr-only">Alert</span></th></tr></thead>
        <tbody className="divide-y divide-zinc-100 tabular-nums">
          {symbols.map((s) => {
            const r: MarketRow | undefined = rows[s];
            return (
              <tr key={s} className="hover:bg-zinc-50">
                <td className="py-2 pl-2"><div className="flex items-center gap-2"><StarToggle symbol={s} /><Link href={`/stock/${s}`} className="group block min-w-0"><span className="font-semibold group-hover:text-emerald-700">{s}</span><span className="block max-w-28 truncate sm:max-w-56 text-xs text-zinc-500">{r?.name ?? "Loading…"}</span></Link></div></td>
                <td className="px-3 py-2 text-right font-medium">{fmt(r?.price)}</td>
                <td className={`px-3 py-2 text-right ${changeColor(r?.change_pct)}`}>{pct(r?.change_pct, 2)}</td>
                <td className="px-3 py-2 text-right">{fmt(r?.fair_value)}</td>
                <td className={`px-3 py-2 text-right ${changeColor(r?.upside_pct)}`}>{pct(r?.upside_pct, 0)}</td>
                <td className={`px-3 py-2 text-right font-semibold ${gradeColor(r?.quality_score)}`}>{r?.quality_score ?? "—"}</td>
                <td className="px-3 py-2">{r ? <ValuationBadge label={r.valuation_label ?? "Not enough data"} /> : "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right"><AlertButton symbol={s} price={r?.price ?? null} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Alerts({ alerts }: { alerts: Alert[] }) {
  const { removeAlert } = useAccount();
  const groups = [["Waiting", alerts.filter((a) => !a.triggered_at)], ["Reached", alerts.filter((a) => a.triggered_at)]] as const;
  return (
    <Card id="alerts" title="Price alerts">
      {alerts.length === 0 && <p className="text-sm text-zinc-600">No alerts yet. Choose “Set alert” on any company.</p>}
      <div className="grid gap-6 md:grid-cols-2">
        {groups.map(([title, list]) => list.length > 0 && (
          <div key={title}>
            <h3 className="mb-1 text-sm font-medium">{title} <span className="font-normal text-zinc-500">({list.length})</span></h3>
            <ul className="divide-y divide-zinc-100">
              {list.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span><Link href={`/stock/${a.symbol}`} className="font-semibold hover:text-emerald-700">{a.symbol}</Link> <span className="tabular-nums">{a.triggered_at ? (a.direction === "above" ? "rose" : "fell") : a.direction === "above" ? "rises" : "falls"} to Rs {fmt(a.triggered_price ?? a.target)}</span>{a.triggered_at && <span className="block text-xs text-zinc-500">Alert set for Rs {fmt(a.target)} · {when(a.triggered_at)}</span>}</span>
                  <button type="button" onClick={() => removeAlert(a.id)} aria-label={`Remove ${a.symbol} alert at Rs ${fmt(a.target)}`} className="cursor-pointer text-xs text-zinc-500 hover:text-rose-600 hover:underline">Remove</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-zinc-500">Prices are checked about every 5 minutes and may be delayed. Each alert goes off once.</p>
    </Card>
  );
}

function Settings() {
  const { me, setEmailAlerts, deleteAccount } = useAccount();
  const user = me!.user!;
  return (
    <Card title="Settings">
      {me!.email_available
        ? <label className="flex cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={user.email_alerts} onChange={(e) => setEmailAlerts(e.target.checked)} className="h-4 w-4 accent-emerald-600" />Email my alerts to {user.email}</label>
        : <p className="text-sm text-zinc-600">Email alerts aren&apos;t set up on this site yet, so alerts appear on the bell at the top.</p>}
      <button type="button" onClick={() => confirm("Delete your account, watchlist, alerts and portfolio? This can't be undone.") && deleteAccount()} className="mt-4 cursor-pointer text-xs text-zinc-500 hover:text-rose-600 hover:underline">Delete my account</button>
    </Card>
  );
}
