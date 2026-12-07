"use client";

import { useEffect, useState } from "react";
import type { Insiders } from "@/lib/api";
import { fmt, rs } from "@/lib/format";
import Explain from "./Explain";
import { Card } from "./StockCards";

const FIRST = 8;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const STYLE: Record<string, string> = { Bought: "bg-emerald-50 text-emerald-700", Sold: "bg-rose-50 text-rose-700" };

function Total({ label, t }: { label: string; t: Insiders["bought"] }) {
  return (
    <div className="rounded-xl bg-zinc-50 px-4 py-3">
      <div className="text-xs text-zinc-500">{label}, last 6 months</div>
      <div className="font-semibold tabular-nums">{t.shares ? `${fmt(t.shares, 0)} shares` : "None found"}</div>
      {t.shares > 0 && <div className="text-xs text-zinc-500">{t.value > 0 && `worth ${rs(t.value)}, `}by {t.people} {t.people === 1 ? "insider" : "insiders"}</div>}
    </div>
  );
}

/** Loaded after the page, because reading new forms takes a few seconds. */
export default function InsiderCard({ symbol }: { symbol: string }) {
  const [data, setData] = useState<Insiders | "error" | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/stocks/${symbol}/insiders`)
      .then((r) => (r.ok ? r.json() : "error"))
      .catch(() => "error" as const)
      .then((next: Insiders | "error") => {
        if (!cancelled) setData(next);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  return (
    <Card id="insiders" title={<>Insider transactions<Explain term="insiders" /></>} aside={<span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">For information only</span>}>
      <p className="mb-4 text-sm text-zinc-600">Shares bought and sold by the company&apos;s own directors, executives and big shareholders. This doesn&apos;t change our prices or verdict.</p>
      {data === null ? <p className="text-sm text-zinc-500" role="status">Checking PSX filings…</p>
        : data === "error" ? <p className="text-sm text-zinc-600">We couldn&apos;t load these right now. Try again later.</p>
        : <History data={data} all={all} showAll={() => setAll(true)} />}
    </Card>
  );
}

function History({ data, all, showAll }: { data: Insiders; all: boolean; showAll: () => void }) {
  const shown = all ? data.trades : data.trades.slice(0, FIRST);
  return (
    <>
      {data.trades.length === 0 && data.unread.length === 0 && <p className="text-sm text-zinc-600">No insider transactions found in the latest PSX filings.</p>}
      {data.trades.length > 0 && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Total label="Bought" t={data.bought} />
            <Total label="Sold" t={data.sold} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-160 text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr>{["Date", "Who", "What"].map((h) => <th key={h} className="pb-2 pr-3 font-normal">{h}</th>)}{["Shares", "Price", "Value", "Owned after", "Filing"].map((h) => <th key={h} className="pb-2 pl-3 text-right font-normal">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 tabular-nums">
                {shown.map((t, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap py-2 pr-3">{day(t.date)}</td>
                    <td className="py-2 pr-3"><div className="font-medium">{t.person}</div>{t.role && <div className="text-xs text-zinc-500">{t.role}</div>}</td>
                    <td className="py-2 pr-3"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STYLE[t.action] ?? "bg-zinc-100 text-zinc-600"}`}>{t.action}</span>{/future/i.test(t.market) && <div className="mt-0.5 text-xs text-zinc-500">Futures</div>}</td>
                    <td className="py-2 pl-3 text-right">{fmt(t.shares, 0)}</td>
                    <td className="whitespace-nowrap py-2 pl-3 text-right">{t.price != null ? `Rs ${fmt(t.price)}` : "—"}</td>
                    <td className="whitespace-nowrap py-2 pl-3 text-right">{t.price != null ? rs(t.price * t.shares) : "—"}</td>
                    <td className="py-2 pl-3 text-right">{fmt(t.held, 0)}{t.held_pct ? <div className="text-xs text-zinc-500">{fmt(t.held_pct)}%</div> : null}</td>
                    <td className="py-2 pl-3 text-right"><a href={t.url} target="_blank" rel="noreferrer" className="text-emerald-700 hover:underline">View</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!all && data.trades.length > FIRST && <button type="button" onClick={showAll} className="mt-3 rounded-md border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-50">Show all {data.trades.length}</button>}
        </>
      )}
      {data.unread.length > 0 && (
        <p className="mt-4 text-sm text-zinc-600">
          We couldn&apos;t read {data.unread.length === 1 ? "this filing" : "these filings"}, so please open {data.unread.length === 1 ? "it" : "them"} on PSX:{" "}
          {data.unread.map((u, i) => <span key={u.url}>{i > 0 && ", "}<a href={u.url} target="_blank" rel="noreferrer" className="text-emerald-700 underline">{day(u.filed)}</a></span>)}. Totals don&apos;t include them.
        </p>
      )}
      <p className="mt-4 text-xs text-zinc-500">Read automatically from PSX filings, so check the original before relying on a figure. PSX lists only each company&apos;s latest filings; we keep them, so this history grows over time. Totals leave out futures, gifts and transfers.</p>
    </>
  );
}
