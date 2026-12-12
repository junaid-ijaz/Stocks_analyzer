"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { IncomePlan, IncomeTest } from "@/lib/api";
import { changeColor, fmt, pct } from "@/lib/format";
import { Card } from "./StockCards";

const PERIODS: Record<number, string> = { 6: "6 months", 12: "1 year", 24: "2 years", 36: "3 years" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KEY = "income-test-months";
const rs = (n: number) => `Rs ${fmt(n, 0)}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const monthName = (key: string) => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;

const noChange = () => () => {};

function savedMonths(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    return n in PERIODS ? n : 12;
  } catch {
    return 12;
  }
}

/** If you had bought this plan some time ago: what it paid, and what the shares are worth now. */
export default function IncomeBacktest({ plan: p }: { plan: IncomePlan }) {
  // The saved choice is read only in the browser, so server and browser HTML match.
  const saved = useSyncExternalStore(noChange, savedMonths, () => 12);
  const [picked, setPicked] = useState<number | null>(null);
  const months = picked ?? saved;
  const [result, setResult] = useState<{ key: string; test: IncomeTest | null } | null>(null);
  const picks = p.picks.map((x) => `${x.symbol}:${Math.round(x.invest)}`).join(",");
  const key = `${picks}|${months}|${p.amount}|${p.period}|${p.tax}`;

  useEffect(() => {
    if (!picks) return;
    const abort = new AbortController();
    const q = new URLSearchParams({ pick: picks, months: String(months), amount: String(p.amount), period: p.period, tax: p.tax });
    fetch(`/api/income-backtest?${q}`, { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((test: IncomeTest) => setResult({ key, test }))
      .catch(() => !abort.signal.aborted && setResult({ key, test: null }));
    return () => abort.abort();
  }, [key, picks, months, p.amount, p.period, p.tax]);

  function choose(n: number) {
    setPicked(n);
    try {
      localStorage.setItem(KEY, String(n));
    } catch {}
  }

  const t = result?.test;
  const loading = !result || result.key !== key;
  return (
    <Card title="Test this plan on the past">
      <p className="-mt-2 text-sm text-zinc-600">What if you had bought these same companies {PERIODS[months]} ago, with the same amount in each? We use their real past prices and dividends.</p>
      <div className="mt-3 flex">
        <div role="group" aria-label="How far back" className="flex rounded-lg bg-zinc-100 p-0.5 text-xs font-medium">
          {Object.entries(PERIODS).map(([n, label]) => (
            <button key={n} type="button" aria-pressed={months === Number(n)} onClick={() => choose(Number(n))} className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 ${months === Number(n) ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}>{label}</button>
          ))}
        </div>
      </div>
      {result && result.key === key && !t ? (
        <p className="mt-4 rounded-lg bg-rose-50 p-4 text-sm text-rose-800">We couldn&apos;t run the test just now. Please try again in a minute.</p>
      ) : !t || loading ? (
        <div className={`mt-4 rounded-lg bg-zinc-100 ${t ? "h-80 opacity-60" : "h-80 animate-pulse"}`} aria-busy />
      ) : t.tested === 0 ? (
        <p className="mt-4 text-sm text-zinc-700">None of these companies has prices going back {PERIODS[months]}. Try a shorter period.</p>
      ) : (
        <Outcome t={t} plan={p} />
      )}
    </Card>
  );
}

function Outcome({ t, plan: p }: { t: IncomeTest; plan: IncomePlan }) {
  const afterTax = p.tax === "none" ? "before tax" : "after tax";
  const per = p.period === "month" ? t.months : p.period === "quarter" ? t.months / 3 : t.months / 12;
  const every = { month: "a month", quarter: "a quarter", year: "a year" }[p.period];
  return (
    <div className="mt-4 space-y-5">
      <p className="text-sm leading-relaxed">
        Bought on <b className="font-semibold">{day(t.start)}</b> for {rs(t.invested)}, {t.tested === 1 ? "it" : `these ${t.tested} companies`} paid{" "}
        <b className="font-semibold">{rs(t.dividends)}</b> in dividends {afterTax}: about {rs(t.dividends / per)} {every}
        {t.goal_met_pct != null && <>, or <b className="font-semibold">{fmt(t.goal_met_pct, 0)}%</b> of your {rs(p.amount)} {every} goal</>}. The shares are now worth {rs(t.value_now)}{" "}
        <span className={changeColor(t.price_change_pct)}>({pct(t.price_change_pct, 1)})</span>.
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={`Dividends received, ${afterTax}`} value={rs(t.dividends)} note={t.goal_met_pct != null ? `${fmt(t.goal_met_pct, 0)}% of the goal for ${PERIODS[t.months]}` : ""} />
        <Tile label={`Average ${every.replace("a ", "per ")}`} value={rs(t.dividends / per)} note={`Your goal: ${rs(p.amount)}`} />
        <Tile label="Shares worth now" value={rs(t.value_now)} note={`${pct(t.price_change_pct, 1)} since you bought`} color={changeColor(t.price_change_pct)} />
        <Tile label="Total gain" value={pct(t.total_return_pct, 1)} note="Dividends plus the change in share prices" color={changeColor(t.total_return_pct)} />
      </div>

      <MonthBars t={t} goal={p.period === "month" ? p.amount : p.period === "quarter" ? p.amount / 3 : p.amount / 12} goalLabel={p.period === "month" ? "Your monthly goal" : `Your goal, spread per month`} />

      <div className="relative overflow-x-auto">
        <table className="w-full min-w-150 text-sm">
          <thead className="bg-zinc-50 text-xs text-zinc-500">
            <tr>
              <th className="py-2 pl-3 text-left font-medium">Company</th>
              <th className="px-3 py-2 text-right font-medium">Bought at</th>
              <th className="px-3 py-2 text-right font-medium">Price now</th>
              <th className="px-3 py-2 text-right font-medium">Price change</th>
              <th className="px-3 py-2 text-right font-medium">Payments</th>
              <th className="px-3 py-2 pr-3 text-right font-medium">Dividends, {afterTax}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 whitespace-nowrap tabular-nums">
            {t.companies.map((c) => c.missing ? (
              <tr key={c.symbol} className="text-zinc-500">
                <td className="py-2 pl-3"><Link href={`/stock/${c.symbol}`} className="font-semibold text-zinc-700 hover:underline">{c.symbol}</Link></td>
                <td colSpan={5} className="px-3 py-2">Not tested: {c.why}.</td>
              </tr>
            ) : (
              <tr key={c.symbol}>
                <td className="py-2 pl-3"><Link href={`/stock/${c.symbol}`} className="font-semibold hover:underline">{c.symbol}</Link><span className="block text-xs text-zinc-500">{fmt(c.shares!, 0)} shares</span></td>
                <td className="px-3 py-2 text-right">Rs {fmt(c.bought_at!)}</td>
                <td className="px-3 py-2 text-right">Rs {fmt(c.now_at!)}</td>
                <td className={`px-3 py-2 text-right ${changeColor(c.price_change_pct)}`}>{pct(c.price_change_pct, 1)}</td>
                <td className="px-3 py-2 text-right">{c.payments!.length}</td>
                <td className="px-3 py-2 pr-3 text-right font-medium">{rs(c.dividends!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-600">
        <b className="font-semibold text-zinc-800">Read this with care.</b> We picked these companies using today&apos;s information, so the test is kinder than real life:
        it shows how they paid, not how a plan made {PERIODS[t.months]} ago would have done. Past dividends don&apos;t promise future ones.
        Prices and dividends are adjusted for bonus shares and splits. Payments are counted on their ex-dates (the cash usually arrives a few weeks later),
        {p.tax === "none" ? " before tax," : ` after ${fmt(t.tax_rate * 100, 0)}% tax,`} and before broker fees. We are not financial advisers.
      </div>
    </div>
  );
}

function Tile({ label, value, note, color = "" }: { label: string; value: string; note: string; color?: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 p-3 sm:p-4">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums sm:text-xl ${color}`}>{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{note}</div>
    </div>
  );
}

/** Dividends by month, against the monthly goal. */
function MonthBars({ t, goal, goalLabel }: { t: IncomeTest; goal: number; goalLabel: string }) {
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(goal, ...t.per_month.map((m) => m.amount)) * 1.1 || 1;
  const shown = active == null ? null : t.per_month[active];
  const quiet = t.per_month.filter((m) => m.amount < 1).length;
  const every = t.per_month.length > 25 ? 6 : 3;
  const label = (key: string, first: boolean) => (first || key.endsWith("-01") ? `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(2, 4)}` : MONTHS[Number(key.slice(5)) - 1]);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold">Dividends month by month</h3>
        <span className="flex items-center gap-2 text-xs text-zinc-600"><span className="inline-block w-5 border-t-2 border-dashed border-zinc-500" />{goalLabel}: {rs(goal)}</span>
      </div>
      <div className="relative mt-3 h-44" onPointerLeave={() => setActive(null)}>
        <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed border-zinc-500" style={{ bottom: `${(goal / top) * 100}%` }} />
        <div className="flex h-full items-end gap-px sm:gap-1">
          {t.per_month.map((m, i) => (
            <button key={m.month} type="button" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} aria-label={`${monthName(m.month)}: ${rs(m.amount)}`} className="flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-end">
              <span className={`block rounded-t-[3px] ${active === i ? "bg-emerald-700" : "bg-emerald-600"}`} style={{ height: `${Math.max((m.amount / top) * 100, m.amount > 0 ? 1 : 0)}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-px border-t border-zinc-200 pt-1 text-[11px] text-zinc-500 sm:gap-1">
        {t.per_month.map((m, i) => (
          <span key={m.month} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
            {i % every === 0 ? label(m.month, every > 3 || i === 0) : t.per_month.length <= 13 && <span className="hidden sm:inline">{label(m.month, false)}</span>}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-sm text-zinc-700">
        {shown ? <><b className="font-semibold">{monthName(shown.month)}:</b> {rs(shown.amount)}</> : `${quiet} of ${t.per_month.length} months brought nothing, so plan to save from the bigger months.`}
      </p>
    </div>
  );
}
