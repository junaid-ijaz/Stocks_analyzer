"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Holding, Portfolio as Report } from "@/lib/api";
import { changeColor, fmt, gradeColor, pct } from "@/lib/format";
import { splitName } from "@/lib/search";
import { useAccount } from "./Account";
import { ValuationBadge } from "./Badge";
import HoldingForm from "./HoldingForm";
import Modal from "./Modal";
import NewsItem from "./NewsItem";
import SectorPie from "./charts/SectorPie";
import { Card } from "./StockCards";

const rupees = (n: number) => `Rs ${fmt(Math.abs(n), 0)}`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${rupees(n)}`;
const ADD = "cursor-pointer rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700";

export default function Portfolio() {
  const { me, signIn } = useAccount();
  const [editing, setEditing] = useState<Holding | "new" | null>(null);
  if (!me) return <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />;
  const count = Object.keys(me.holdings).length;

  if (!me.user || !count) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white px-6 py-14 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Portfolio check-up</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600">Add the shares you own and we&apos;ll tell you, in plain words:</p>
        <ul className="mx-auto mt-4 w-fit space-y-1.5 text-left text-sm">
          {["Is too much of your money in one place?", "Do any of your companies look overvalued or weak?", "What happens if interest rates or oil prices change?", "Which news affects you?"].map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="text-emerald-600">✓</span>{t}</li>)}
        </ul>
        <button type="button" onClick={() => (me.user ? setEditing("new") : signIn("Sign in to save your portfolio. Only you can see it."))} className={`mt-7 ${ADD}`}>{me.user ? "Add your first shares" : "Sign in with Google"}</button>
        <Editor editing={editing} onClose={() => setEditing(null)} />
      </div>
    );
  }
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Portfolio check-up</h1>
        <button type="button" onClick={() => setEditing("new")} className={ADD}>Add shares</button>
      </div>
      <Checkup version={JSON.stringify(me.holdings)} onEdit={setEditing} />
      <Editor editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function Editor({ editing, onClose }: { editing: Holding | "new" | null; onClose: () => void }) {
  const h = editing && editing !== "new" ? editing : null;
  return (
    <Modal open={editing !== null} onClose={onClose} title={h ? `Your ${h.symbol} shares` : "Add shares you own"}>
      <HoldingForm symbol={h?.symbol} price={h?.price} onDone={onClose} />
    </Modal>
  );
}

/** version changes whenever the shares do, so the check-up is worked out again. */
function Checkup({ version, onEdit }: { version: string; onEdit: (h: Holding) => void }) {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/portfolio", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((r: Report) => {
          if (cancelled) return;
          setReport(r);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [version]);

  const warning = failed && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">We couldn&apos;t load the latest figures. We&apos;ll keep trying.</p>;
  if (!report) return warning || <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />;
  return (
    <div className="space-y-4">
      {warning}
      {report.total && <Totals total={report.total} />}
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3"><Checks checks={report.checks} /></div>
        <div className="lg:col-span-2"><Sectors sectors={report.sectors} holdings={report.holdings} /></div>
      </div>
      <Holdings rows={report.holdings} onEdit={onEdit} />
      {report.scenarios.length > 0 && <Scenarios list={report.scenarios} />}
      {report.news.length > 0 && (
        <Card title="News that affects you" aside={<Link href="/news" className="text-sm font-medium text-emerald-700 hover:underline">All news</Link>}>
          <div className="divide-y divide-zinc-100">{report.news.map((n) => <div key={n.url} className="py-4 first:pt-0 last:pb-0"><NewsItem item={n} /></div>)}</div>
        </Card>
      )}
      <p className="text-xs leading-relaxed text-zinc-500">This points out things to look into. It isn&apos;t advice to buy or sell, and it doesn&apos;t know about your other savings or plans. Prices may be delayed.</p>
    </div>
  );
}

function Totals({ total: t }: { total: NonNullable<Report["total"]> }) {
  const tiles = [
    { label: "Worth today", value: rupees(t.value), color: "", note: "" },
    { label: "Change today", value: t.today == null ? "—" : signed(t.today), color: changeColor(t.today), note: "" },
    { label: "Profit or loss", value: t.gain == null ? "—" : `${signed(t.gain)} (${pct(t.gain_pct)})`, color: changeColor(t.gain), note: t.gain == null ? "Add what you paid to see this" : t.gain_covers_all ? "" : "Only shares with a price paid" },
    { label: "Dividends, last 12 months", value: t.dividends ? `${t.dividends_minimum ? "At least " : ""}${rupees(t.dividends)}` : "None found", color: "", note: t.dividends ? "For the shares you own now, before tax" : "" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {tiles.map((x) => (
        <div key={x.label} className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs text-zinc-500">{x.label}</div>
          <div className={`mt-1 text-xl font-semibold tabular-nums ${x.color}`}>{x.value}</div>
          {x.note && <div className="mt-0.5 text-xs text-zinc-500">{x.note}</div>}
        </div>
      ))}
    </div>
  );
}

const LEVELS = {
  problem: { mark: "!", word: "Look into this", style: "bg-rose-100 text-rose-700" },
  watch: { mark: "!", word: "Worth watching", style: "bg-amber-100 text-amber-800" },
  unknown: { mark: "?", word: "Can't tell", style: "bg-zinc-100 text-zinc-600" },
  good: { mark: "✓", word: "Good", style: "bg-emerald-100 text-emerald-700" },
};

function Checks({ checks }: { checks: Report["checks"] }) {
  const n = (l: keyof typeof LEVELS) => checks.filter((c) => c.level === l).length;
  const look = n("problem"), watch = n("watch");
  const summary = look ? `${look} ${look === 1 ? "thing" : "things"} to look into` : watch ? `${watch} ${watch === 1 ? "thing" : "things"} worth watching` : n("good") ? "Nothing worrying found" : "Not enough to go on yet";
  return (
    <Card title="Your check-up" aside={<span className="text-sm font-medium text-zinc-700">{summary}</span>}>
      <ul className="space-y-4">
        {checks.map((c) => (
          <li key={c.title} className="flex gap-3">
            <span aria-hidden className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm font-bold ${LEVELS[c.level].style}`}>{LEVELS[c.level].mark}</span>
            <div>
              <h3 className="text-sm font-semibold">{c.title} <span className="font-normal text-zinc-500">· {LEVELS[c.level].word}</span></h3>
              <p className="text-sm text-zinc-600">{c.text}</p>
            </div>
          </li>
        ))}
        {checks.length === 0 && <li className="text-sm text-zinc-600">We have no current price for your shares, so we can&apos;t check them yet.</li>}
      </ul>
    </Card>
  );
}

const VIEWS = { bars: "Bars", pie: "Pie chart" };
type View = keyof typeof VIEWS;
const VIEW_KEY = "portfolio-sector-view";

function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "bars" ? "bars" : "pie";
  } catch {
    return "pie"; // storage blocked
  }
}

function Sectors({ sectors, holdings }: { sectors: Report["sectors"]; holdings: Holding[] }) {
  // Only ever drawn in the browser, so reading the saved choice straight away is safe.
  const [view, setView] = useState<View>(savedView);

  function choose(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }

  const toggle = (
    <div role="group" aria-label="Show as" className="flex rounded-lg bg-zinc-100 p-0.5 text-xs font-medium">
      {(Object.keys(VIEWS) as View[]).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => choose(v)} className={`cursor-pointer rounded-md px-3 py-1.5 ${view === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}>{VIEWS[v]}</button>)}
    </div>
  );
  return (
    <Card title="Where your money is" aside={sectors.length > 0 && toggle}>
      {view === "pie" && sectors.length > 0
        ? <SectorPie sectors={sectors.map((x) => ({ ...x, symbols: holdings.filter((h) => h.sector === x.name && h.weight != null).map((h) => h.symbol) }))} />
        : (
          <ul className="space-y-3">
            {sectors.map((x) => (
              <li key={x.name}>
                <div className="flex justify-between gap-3 text-sm"><span>{x.name}</span><span className="tabular-nums text-zinc-600">{fmt(x.weight, 0)}%</span></div>
                <div className="mt-1 h-2 rounded-full bg-zinc-100"><div className="h-2 rounded-full bg-emerald-600" style={{ width: `${Math.max(x.weight, 1)}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

function Holdings({ rows, onEdit }: { rows: Holding[]; onEdit: (h: Holding) => void }) {
  return (
    <section className="relative overflow-x-auto rounded-xl border border-zinc-200 bg-white">
      <h2 className="px-5 py-4 font-semibold">Your shares</h2>
      <table className="w-full min-w-200 text-sm">
        <thead className="bg-zinc-50 text-xs text-zinc-500"><tr><th className="py-2 pl-5 text-left font-medium">Company</th>{["Shares", "Price", "Worth", "Of total", "Profit or loss", "Health"].map((h) => <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>)}<th className="px-3 py-2 text-left font-medium">Valuation</th><th className="px-3 py-2"><span className="sr-only">Change</span></th></tr></thead>
        <tbody className="divide-y divide-zinc-100 tabular-nums">
          {rows.map((r) => (
            <tr key={r.symbol} className="hover:bg-zinc-50">
              <td className="py-2 pl-5"><Link href={`/stock/${r.symbol}`} className="group block"><span className="font-semibold group-hover:text-emerald-700">{r.symbol}</span><span className="block max-w-32 truncate text-xs text-zinc-500 sm:max-w-56">{splitName(r.name).name}</span></Link></td>
              <td className="px-3 py-2 text-right">{fmt(r.shares, 0)}</td>
              <td className="px-3 py-2 text-right">{fmt(r.price)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{r.value == null ? "No price" : rupees(r.value)}</td>
              <td className="px-3 py-2 text-right">{r.weight == null ? "—" : `${fmt(r.weight, 0)}%`}</td>
              <td className={`whitespace-nowrap px-3 py-2 text-right ${changeColor(r.gain)}`}>{r.gain == null ? "—" : <>{signed(r.gain)}<span className="block text-xs">{pct(r.gain_pct)}</span></>}</td>
              <td className={`px-3 py-2 text-right font-semibold ${gradeColor(r.health)}`}>{r.health ?? "—"}</td>
              <td className="px-3 py-2"><ValuationBadge label={r.label ?? "Not enough data"} /></td>
              <td className="px-3 py-2 pr-5 text-right"><button type="button" onClick={() => onEdit(r)} aria-label={`Edit ${r.symbol}`} className="cursor-pointer text-emerald-700 hover:underline">Edit</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Scenarios({ list }: { list: Report["scenarios"] }) {
  const part = (n: number) => (n < 0.5 ? "under 1" : fmt(n, 0));
  return (
    <Card title="What if…">
      <p className="-mt-1 mb-4 text-sm text-zinc-600">How much of your money is in sectors that each event usually helps or hurts.</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map((s) => (
          <li key={s.title} className="rounded-lg border border-zinc-200 p-4 text-sm">
            <h3 className="font-semibold">{s.title}</h3>
            <div className="mt-2 space-y-1">
              {s.helped.length > 0 && <p><span className="font-medium text-emerald-700"><span aria-hidden className="text-[10px]">▲</span> Helps {part(s.helped_pct)}%</span> <span className="text-zinc-600">{s.helped.join(", ")}</span></p>}
              {s.hurt.length > 0 && <p><span className="font-medium text-rose-700"><span aria-hidden className="text-[10px]">▼</span> Hurts {part(s.hurt_pct)}%</span> <span className="text-zinc-600">{s.hurt.join(", ")}</span></p>}
            </div>
            <p className="mt-2 text-xs text-zinc-500">{s.why}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
