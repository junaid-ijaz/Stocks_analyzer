"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { IncomeOption, IncomePeriod, IncomePlan, TaxStatus } from "@/lib/api";
import { fmt, gradeColor } from "@/lib/format";
import { searchCompanies, splitName } from "@/lib/search";
import { ValuationBadge } from "./Badge";
import IncomeBacktest from "./IncomeBacktest";
import Modal from "./Modal";
import { Card } from "./StockCards";

const PERIODS: Record<IncomePeriod, { every: string }> = { month: { every: "a month" }, quarter: { every: "a quarter" }, year: { every: "a year" } };
const TAXES: Record<TaxStatus, string> = { filer: "Filer (15% tax)", nonfiler: "Non-filer (30% tax)", none: "Before tax" };
const PRESETS = [10000, 20000, 50000, 100000];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MAX_AMOUNT = 100_000_000;

const rs = (n: number) => `Rs ${fmt(n, 0)}`;
const pick = <T extends string>(value: string | null, options: Record<T, unknown>, fallback: T): T => (value && value in options ? (value as T) : fallback);

export default function IncomePlanner() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const amount = Math.min(MAX_AMOUNT, Math.max(0, Math.round(Number(params.get("amount") ?? 20000)) || 0));
  const period = pick(params.get("period"), PERIODS, "month");
  const tax = pick(params.get("tax"), TAXES, "filer");
  const count = Math.min(12, Math.max(3, Number(params.get("count")) || 8));
  const shariah = params.get("shariah") === "1";
  const chosen = (params.get("pick") ?? "").split(",").filter((s) => /^[A-Z0-9]{1,12}$/.test(s)).slice(0, 20);
  const pickParam = chosen.join(",");

  const [typed, setTyped] = useState(String(amount));
  const [plan, setPlan] = useState<IncomePlan | null>(null);
  const [failed, setFailed] = useState(false);

  /** Choices live in the address, so a plan can be shared or bookmarked. */
  function set(change: Record<string, string | number | boolean | string[]>) {
    // The address as it is now: a choice made a moment ago may not have reached `params` yet.
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) {
      if (Array.isArray(v)) {
        if (v.length) next.set(k, v.join(","));
        else next.delete(k);
      } else next.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
    }
    router.replace(`${pathname}?${next}`, { scroll: false });
  }

  // Wait until they stop typing.
  useEffect(() => {
    const n = Math.round(Number(typed.replaceAll(",", "")));
    if (!Number.isFinite(n) || n <= 0 || n === amount) return;
    const id = setTimeout(() => set({ amount: Math.min(n, MAX_AMOUNT) }), 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set reads the address itself, so it is never out of date
  }, [typed]);

  useEffect(() => {
    if (amount <= 0) return;
    let cancelled = false;
    fetch(`/api/income-plan?amount=${amount}&period=${period}&tax=${tax}&count=${count}&shariah=${shariah}&pick=${pickParam}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((p: IncomePlan) => {
        if (cancelled) return;
        setPlan(p);
        setFailed(false);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [amount, period, tax, count, shariah, pickParam]);

  const current = plan && plan.amount === amount && plan.period === period && plan.tax === tax && plan.count === count && plan.shariah_only === shariah && (plan.chosen_by === "you") === chosen.length > 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dividend income planner</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">Choose the income you would like from dividends. We work out how much you would need to invest, and suggest a spread of companies that have paid steady dividends.</p>
      </div>

      <Disclaimer />

      <section className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="flex flex-wrap items-end gap-x-3 gap-y-3 text-lg">
          <span className="pb-2">I would like</span>
          <label className="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
            <span className="text-zinc-500">Rs</span>
            <input inputMode="numeric" aria-label="Income you want, in rupees" value={typed} onChange={(e) => setTyped(e.target.value.replace(/[^\d,]/g, ""))} className="w-32 bg-transparent py-2 font-semibold tabular-nums outline-none" />
          </label>
          <span className="pb-2">every</span>
          <Choice<IncomePeriod> label="How often" options={{ month: "Month", quarter: "Quarter", year: "Year" }} value={period} onChange={(v) => set({ period: v })} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((n) => <button key={n} type="button" onClick={() => { setTyped(String(n)); set({ amount: n }); }} className={`cursor-pointer rounded-full px-3 py-1 text-sm ${n === amount ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}>{rs(n)}</button>)}
        </div>
        <div className="mt-5 grid gap-4 border-t border-zinc-100 pt-4 text-sm sm:grid-cols-3">
          <label className="block">
            <span className="text-zinc-600">Your tax status</span>
            <select value={tax} onChange={(e) => set({ tax: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2">
              {Object.entries(TAXES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {chosen.length ? (
            <div>
              <span className="text-zinc-600">Companies</span>
              <p className="mt-1 py-2">You chose {chosen.length}. <button type="button" onClick={() => set({ pick: [] })} className="cursor-pointer font-medium text-emerald-700 hover:underline">Use our suggestion</button></p>
            </div>
          ) : (
            <label className="block">
              <span className="text-zinc-600">Spread across</span>
              <select value={count} onChange={(e) => set({ count: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2">
                {[5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n} companies</option>)}
              </select>
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2 self-end pb-2">
            <input type="checkbox" checked={shariah} onChange={(e) => set({ shariah: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
            Shariah-compliant companies only
          </label>
        </div>
      </section>

      {failed && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">We couldn&apos;t work out a plan right now. Please try again in a minute.</p>}
      {!plan && !failed && <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />}
      {plan && <div className={current ? "" : "opacity-60 transition-opacity"}><Result plan={plan} choose={(symbols) => set({ pick: symbols })} /></div>}
    </div>
  );
}

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-zinc-200 bg-white p-1 text-sm">
      {(Object.keys(options) as T[]).map((k) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={`cursor-pointer rounded-md px-3 py-1.5 font-medium ${value === k ? "bg-emerald-600 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}>{options[k]}</button>)}
    </div>
  );
}

function Disclaimer() {
  return (
    <div role="note" className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-200 font-bold">!</span>
      <p><b className="font-semibold">We are not financial advisers.</b> This is a tool to help you think and decide, not advice to buy anything. It assumes companies keep paying what they paid over the last 12 months, and they may not. Share prices go up and down, and you can lose money. Please do your own research, or speak to a licensed adviser, before you invest.</p>
    </div>
  );
}

type Choose = (symbols: string[]) => void;

function Result({ plan: p, choose }: { plan: IncomePlan; choose: Choose }) {
  const period = PERIODS[p.period];
  if (!p.total) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white px-6 py-12 text-center">
        <p className="font-medium">{p.chosen_by === "you" ? "None of the companies you chose paid a dividend we can use" : "No company meets all our checks right now"}{p.shariah_only ? " among Shariah-compliant companies" : ""}.</p>
        <p className="mt-1 text-sm text-zinc-600">{p.options.length ? "Choose companies yourself from every dividend payer we found." : p.shariah_only ? "Try including all companies." : "Please check again later, as prices and dividends change."}</p>
        {p.options.length > 0 && <div className="mt-5"><ChooseButton plan={p} choose={choose} /></div>}
      </div>
    );
  }
  const t = p.total;
  const afterTax = p.tax === "none" ? "before tax" : `after ${Math.round(p.tax_rate * 100)}% tax`;
  const cut = 0.8; // "what if dividends fall by a fifth"
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
        <p className="text-sm text-emerald-900">To get about {rs(p.amount)} {period.every} {afterTax}, you would need to invest about</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-zinc-900 sm:text-4xl">{rs(t.invest)}</p>
        <p className="mt-2 text-sm text-zinc-700">in the {p.picks.length} companies below. Together they paid <b className="font-semibold">{fmt(t.yield_pct, 1)}%</b> of their price in dividends over the last year.</p>
      </section>

      {p.chosen_by === "us" && p.picks.length < p.count && (
        <p className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700">
          You asked for {p.count} companies, but only {p.picks.length} {p.picks.length === 1 ? "passes" : "pass"} all our checks{p.shariah_only ? " among Shariah-compliant companies" : ""}{p.qualified > p.picks.length ? `, with no more than 2 from one sector` : ""}. Fewer companies means more risk if one cuts its dividend. You can add others yourself with “Choose companies”.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: `Dividends a year, ${afterTax}`, value: rs(t.yearly_after_tax) },
          { label: `Average ${period.every.replace("a ", "per ")}`, value: rs(t.per_period_after_tax) },
          { label: p.tax === "none" ? "Tax" : `Tax held back (${Math.round(p.tax_rate * 100)}%)`, value: p.tax === "none" ? "Not counted" : rs(t.tax) },
          { label: "If dividends fall by a fifth", value: `${rs(t.per_period_after_tax * cut)} ${period.every}` },
        ].map((x) => (
          <div key={x.label} className="rounded-xl border border-zinc-200 bg-white p-4">
            <div className="text-xs text-zinc-500">{x.label}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">{x.value}</div>
          </div>
        ))}
      </div>

      <Picks plan={p} choose={choose} />
      {p.period !== "year" && <Calendar plan={p} />}
      <IncomeBacktest plan={p} />
      <HowWeChose plan={p} />
      <p className="text-xs leading-relaxed text-zinc-500">
        Amounts use today&apos;s prices and are rounded to whole shares. Dividend tax is withheld by the company; most pay 15% for people on the FBR&apos;s active taxpayer list and 30% for others, but a few differ and the rates change with budgets. Zakat may also be deducted unless you have filed an exemption. Brokers charge a small fee to buy shares.
      </p>
    </div>
  );
}

function Picks({ plan: p, choose }: { plan: IncomePlan; choose: Choose }) {
  return (
    <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div>
          <h2 className="font-semibold">{p.chosen_by === "you" ? "Your companies" : "Our suggestion"}</h2>
          <p className="text-sm text-zinc-600">About the same amount in each, so one cut dividend doesn&apos;t hurt too much.</p>
        </div>
        <div className="flex items-center gap-3">
          {p.chosen_by === "you" && <button type="button" onClick={() => choose([])} className="cursor-pointer text-sm font-medium text-zinc-600 hover:text-zinc-900 hover:underline">Use our suggestion</button>}
          <ChooseButton plan={p} choose={choose} />
        </div>
      </div>
      <div className="relative overflow-x-auto">
      <table className="w-full min-w-200 text-sm">
        <thead className="bg-zinc-50 text-xs text-zinc-500">
          <tr>
            <th className="py-2 pl-5 text-left font-medium">Company</th>
            {["Price", "Shares", "Invest", "Dividend", "Yearly, after tax"].map((h) => <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>)}
            <th className="px-3 py-2 text-left font-medium">Usually pays in</th>
            <th className="px-3 py-2 text-right font-medium">Health</th>
            <th className="px-3 py-2 text-left font-medium">Valuation</th>
            <th className="px-3 py-2 pr-5"><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 tabular-nums">
          {p.picks.map((x) => (
            <tr key={x.symbol} className="hover:bg-zinc-50">
              <td className="py-2 pl-5"><Link href={`/stock/${x.symbol}`} className="group block"><span className="font-semibold group-hover:text-emerald-700">{x.symbol}</span><span className="block max-w-36 truncate text-xs text-zinc-500 sm:max-w-56">{splitName(x.name).name} · {x.sector}</span></Link>{!x.passed && x.reason && <span className="mt-0.5 block text-xs text-amber-700">⚠ <span className="first-letter:uppercase">{x.reason}</span></span>}</td>
              <td className="px-3 py-2 text-right">{fmt(x.price)}</td>
              <td className="px-3 py-2 text-right">{fmt(x.shares, 0)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{rs(x.invest)}</td>
              <td className="px-3 py-2 text-right">{fmt(x.yield_pct, 1)}%</td>
              <td className="whitespace-nowrap px-3 py-2 text-right">{rs(x.yearly_after_tax)}</td>
              <td className="px-3 py-2 text-zinc-600">{x.months.map((m) => MONTHS[m - 1]).join(", ")}</td>
              <td className={`px-3 py-2 text-right font-semibold ${gradeColor(x.health)}`}>{x.health ?? "—"}</td>
              <td className="px-3 py-2"><ValuationBadge label={x.label} /></td>
              <td className="px-3 py-2 pr-5 text-right">{p.picks.length > 1 && <button type="button" onClick={() => choose(p.picks.map((y) => y.symbol).filter((s) => s !== x.symbol))} aria-label={`Remove ${x.symbol}`} title={`Remove ${x.symbol}`} className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-lg leading-none text-zinc-400 hover:bg-zinc-100 hover:text-rose-600">×</button>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-zinc-200 font-semibold tabular-nums">
          <tr>
            <td className="py-2 pl-5">Total</td><td /><td />
            <td className="whitespace-nowrap px-3 py-2 text-right">{rs(p.total!.invest)}</td>
            <td className="px-3 py-2 text-right">{fmt(p.total!.yield_pct, 1)}%</td>
            <td className="whitespace-nowrap px-3 py-2 text-right">{rs(p.total!.yearly_after_tax)}</td>
            <td colSpan={4} />
          </tr>
        </tfoot>
      </table>
      </div>
    </section>
  );
}

/** Expected dividends by month, against the steady amount they asked for. */
function Calendar({ plan: p }: { plan: IncomePlan }) {
  const [active, setActive] = useState<number | null>(null);
  const perMonth = p.total!.yearly_after_tax / 12;
  const target = p.period === "month" ? p.amount : p.amount / 3;
  const top = Math.max(target, ...p.months.map((m) => m.amount)) * 1.1;
  const empty = p.months.filter((m) => m.amount < 1).map((m) => MONTHS[m.month - 1]);
  const shown = active == null ? null : p.months[active];
  return (
    <Card title="When the money usually comes">
      <p className="-mt-2 mb-4 text-sm text-zinc-600">
        Companies pay a few times a year, not every month, so some months bring much more than others.
        {p.period === "month" ? ` To have ${rs(p.amount)} every month, save from the bigger months for the quieter ones.` : " Some quarters bring more than others."}
      </p>
      <div className="relative h-52" onPointerLeave={() => setActive(null)}>
        <div className="absolute inset-x-0 border-t border-zinc-400" style={{ bottom: `${(target / top) * 100}%` }}>
          <span className="absolute -top-5 right-0 bg-white pl-1 text-xs text-zinc-600">{p.period === "month" ? "Your monthly target" : "A third of your quarterly target"}</span>
        </div>
        <div className="flex h-full items-end gap-1 sm:gap-2">
          {p.months.map((m, i) => (
            <button key={m.month} type="button" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} aria-label={`${MONTHS[i]}: ${rs(m.amount)}`} className="flex h-full flex-1 cursor-pointer flex-col justify-end">
              <span className={`block rounded-t-[4px] ${active === i ? "bg-emerald-700" : "bg-emerald-600"}`} style={{ height: `${Math.max((m.amount / top) * 100, m.amount > 0 ? 1 : 0)}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-1 border-t border-zinc-200 pt-1 text-center text-[11px] text-zinc-500 sm:gap-2">{MONTHS.map((m) => <span key={m} className="flex-1">{m}</span>)}</div>
      <p aria-live="polite" className="mt-3 min-h-5 text-sm text-zinc-700">
        {shown ? <><b className="font-semibold">{MONTHS[shown.month - 1]}:</b> about {rs(shown.amount)} {p.tax === "none" ? "before tax" : "after tax"}</> : `On average ${rs(perMonth)} a month.${empty.length ? ` Nothing usually comes in ${empty.join(", ")}.` : ""}`}
      </p>
      <p className="mt-1 text-xs text-zinc-500">Months are when each company went ex-dividend last year; the cash usually arrives a few weeks later. Next year&apos;s dates may differ.</p>
    </Card>
  );
}

function HowWeChose({ plan: p }: { plan: IncomePlan }) {
  return (
    <Card title="How we chose these companies">
      <p className="text-sm text-zinc-600">We looked at {p.considered} companies that have paid dividends, and {p.qualified} passed every check. Each company must have:</p>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {[
          "Paid a dividend in each of the last 4 years, never cutting it by more than 40%",
          "Paid between 3% and 20% of its price in the last 12 months",
          "Paid out no more than it earned",
          "A financial health score of 55 or more",
          "A good size and regular trading, so shares are easy to buy and sell",
          "A price that doesn't look overvalued",
        ].map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="text-emerald-600">✓</span>{t}</li>)}
      </ul>
      <p className="mt-4 text-sm text-zinc-600">Among those, we prefer higher dividends from healthier companies, take no more than 2 from one sector, and{p.period === "year" ? "" : " favour companies that pay in different months, and"} put about the same amount in each.</p>
      {p.left_out.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-emerald-700">Why other companies were left out</summary>
          <ul className="mt-2 space-y-1 text-zinc-600">{p.left_out.map((x) => <li key={x.reason} className="flex justify-between gap-4 sm:max-w-md"><span className="first-letter:uppercase">{x.reason}</span><span className="tabular-nums">{x.count}</span></li>)}</ul>
        </details>
      )}
    </Card>
  );
}

function ChooseButton({ plan, choose }: { plan: IncomePlan; choose: Choose }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="cursor-pointer rounded-lg border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50">Choose companies</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Choose companies" wide>
        <Chooser plan={plan} onDone={(symbols) => { choose(symbols); setOpen(false); }} />
      </Modal>
    </>
  );
}

type Sort = "suggested" | "dividend" | "health";
const SORTS: Record<Sort, (a: IncomeOption, b: IncomeOption) => number> = {
  suggested: () => 0, // the order we send: those that pass first, best first
  dividend: (a, b) => b.yield_pct - a.yield_pct,
  health: (a, b) => (b.health ?? 0) - (a.health ?? 0),
};

/** Every company that paid a dividend in the last year; those failing a check say why. */
function Chooser({ plan, onDone }: { plan: IncomePlan; onDone: (symbols: string[]) => void }) {
  const [picked, setPicked] = useState(() => plan.picks.map((p) => p.symbol));
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("suggested");
  const [others, setOthers] = useState(false);
  const pool = plan.options.filter((o) => others || o.passed || picked.includes(o.symbol));
  const found = query.trim() ? searchCompanies(pool, query) : [...pool].sort(SORTS[sort]);
  const passed = plan.options.filter((o) => o.passed).length;
  const toggle = (s: string) => setPicked(picked.includes(s) ? picked.filter((x) => x !== s) : picked.length < 20 ? [...picked, s] : picked);

  return (
    <div className="text-sm">
      <p className="text-zinc-600">{passed} companies pass all our checks. {plan.options.length - passed} more paid a dividend in the last year but failed a check; you can still pick them, and we show why.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or symbol" aria-label="Search companies" className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20" />
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-zinc-300 bg-white px-3 py-2">
          <option value="suggested">Best match first</option>
          <option value="dividend">Highest dividend</option>
          <option value="health">Healthiest</option>
        </select>
      </div>
      <label className="mt-3 flex w-fit cursor-pointer items-center gap-2">
        <input type="checkbox" checked={others} onChange={(e) => setOthers(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
        Also show the {plan.options.length - passed} that failed a check
      </label>
      <ul className="mt-3 max-h-[50dvh] divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200">
        {found.map((o) => (
          <li key={o.symbol}>
            <label className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-zinc-50 ${picked.includes(o.symbol) ? "bg-emerald-50/60" : ""}`}>
              <input type="checkbox" checked={picked.includes(o.symbol)} onChange={() => toggle(o.symbol)} className="mt-1 h-4 w-4 shrink-0 accent-emerald-600" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate"><b className="font-semibold">{o.symbol}</b> <span className="text-zinc-600">{splitName(o.name).name}</span></span>
                  <span className="shrink-0 font-medium tabular-nums">{fmt(o.yield_pct, 1)}%</span>
                </span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                  <span>{o.sector}</span>
                  <span>Health <b className={`font-semibold ${gradeColor(o.health)}`}>{o.health ?? "—"}</b></span>
                  <span>{o.label}</span>
                  <span>Pays in {o.months.map((m) => MONTHS[m - 1]).join(", ")}</span>
                </span>
                {o.passed ? <span className="mt-0.5 block text-xs text-emerald-700">✓ Passes all our checks</span> : <span className="mt-0.5 block text-xs text-amber-700">⚠ <span className="first-letter:uppercase">{o.reason}</span></span>}
              </span>
            </label>
          </li>
        ))}
        {found.length === 0 && <li className="px-3 py-6 text-center text-zinc-600">{query ? "No company found. Try “Also show the ones that failed a check”." : "No companies here."}</li>}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-zinc-600">{picked.length} chosen{picked.length >= 20 ? " (the most you can choose)" : ""}</span>
        <div className="flex gap-2">
          {picked.length > 0 && <button type="button" onClick={() => setPicked([])} className="cursor-pointer rounded-lg px-3 py-2 font-medium text-zinc-600 hover:bg-zinc-100">Clear</button>}
          <button type="button" disabled={!picked.length} onClick={() => onDone(picked)} className="cursor-pointer rounded-lg bg-emerald-600 px-5 py-2 font-medium text-white hover:bg-emerald-700 disabled:cursor-default disabled:opacity-50">Use {picked.length || ""} {picked.length === 1 ? "company" : "companies"}</button>
        </div>
      </div>
    </div>
  );
}
