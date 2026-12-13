"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fmt } from "@/lib/format";
import { CURRENT, PREVIOUS, bonusTax, marginalRate, parts, pay } from "@/lib/salaryTax";
import { parseAmount } from "@/lib/zakat";

/**
 * Salary tax calculator. The salary typed stays in this browser (localStorage): nothing is sent to us.
 * Answer first (take-home a month), then how the salary fills the slabs, what this year's budget
 * changed, and what a raise, bonus or job offer is worth after tax.
 */

type Period = "month" | "year";
type WhatIf = "raise" | "bonus" | "offer";
type Saved = { amount: string; period: Period; whatIf: WhatIf; raise: number; bonus: string; offer: string };

const KEY = "salary-tax-v1";
const EMPTY: Saved = { amount: "", period: "month", whatIf: "raise", raise: 10, bonus: "", offer: "" };
const QUICK = [50_000, 100_000, 200_000, 500_000];
const TAX_FREE = CURRENT.slabs[1].from;

// Darker for a higher rate; the tax-free slab is grey. One per slab of CURRENT, lowest first.
const SHADES = ["bg-zinc-200", "bg-rose-100", "bg-rose-200", "bg-rose-300", "bg-rose-400", "bg-rose-500", "bg-rose-600", "bg-rose-700"];

const rs = (n: number) => `Rs ${fmt(Math.round(n), 0)}`;
const pc = (n: number, digits = 1) => `${fmt(n * 100, digits)}%`;

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return saved && typeof saved === "object" ? { ...EMPTY, ...saved } : EMPTY;
  } catch {
    return EMPTY;
  }
}

const noSubscribe = () => () => {};

/** Rendered in the browser only, as what was saved lives there. */
export default function SalaryTaxCalculator() {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!mounted) return <div className="h-[32rem] animate-pulse rounded-xl bg-zinc-200/60" />;
  return <Calculator />;
}

function Calculator() {
  const [v, setV] = useState<Saved>(load);
  const set = (change: Partial<Saved>) => setV((old) => ({ ...old, ...change }));

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(v));
  }, [v]);

  const typed = parseAmount(v.amount);
  const yearly = v.period === "month" ? typed * 12 : typed;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label htmlFor="salary" className="font-semibold">Your salary before tax</label>
          <div className="flex rounded-lg border border-zinc-300 p-0.5 text-sm" role="radiogroup" aria-label="Salary period">
            {(["month", "year"] as const).map((p) => (
              <button
                key={p} type="button" role="radio" aria-checked={v.period === p}
                onClick={() => set({ period: p, amount: typed ? fmt(p === "month" ? yearly / 12 : yearly, 0) : v.amount })}
                className={`cursor-pointer rounded-md px-3 py-1 ${v.period === p ? "bg-emerald-600 font-medium text-white" : "text-zinc-600 hover:bg-zinc-50"}`}
              >
                {p === "month" ? "A month" : "A year"}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 flex items-center rounded-xl border-2 border-zinc-300 bg-white focus-within:border-emerald-500">
          <span className="pl-4 text-xl text-zinc-500">Rs</span>
          <input
            id="salary" type="text" inputMode="decimal" autoComplete="off" placeholder="0" value={v.amount}
            onChange={(e) => set({ amount: e.target.value.replace(/[^\d.,\s]/g, "") })}
            onBlur={() => typed && set({ amount: fmt(typed, 0) })}
            className="w-full min-w-0 bg-transparent px-3 py-3 text-2xl font-semibold tabular-nums outline-none sm:text-3xl"
          />
          <span className="pr-4 text-sm whitespace-nowrap text-zinc-500">{v.period === "month" ? "a month" : "a year"}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => set({ amount: fmt(q, 0), period: "month" })}
              className="cursor-pointer rounded-full border border-zinc-300 px-3 py-1 text-sm text-zinc-700 tabular-nums hover:border-emerald-500 hover:text-emerald-700">
              {fmt(q, 0)} a month
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          Enter your taxable salary: leave out tax-free allowances, such as a medical allowance of up to 10% of basic pay when your
          employer doesn&apos;t also pay your medical bills. Tax year {CURRENT.label} (July {CURRENT.year - 1} to June {CURRENT.year}), {CURRENT.law}.
        </p>
      </section>

      {yearly > 0 && (
        <>
          <Answer yearly={yearly} />
          <Slabs yearly={yearly} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <WhatIfs yearly={yearly} v={v} set={set} />
            <Budget yearly={yearly} />
          </div>
        </>
      )}
      {yearly === 0 && (
        <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">Type your salary, or pick one above, to see your tax.</p>
      )}
    </div>
  );
}

function Answer({ yearly }: { yearly: number }) {
  const now = pay(yearly);
  const marginal = marginalRate(yearly);
  if (now.tax === 0) {
    return (
      <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5" aria-live="polite">
        <div className="text-sm text-emerald-900">Take-home a month</div>
        <div className="text-4xl font-semibold tabular-nums text-emerald-800">{rs(yearly / 12)}</div>
        <p className="mt-2 text-sm text-emerald-900">
          No income tax: salaries up to {rs(TAX_FREE / 12)} a month ({rs(TAX_FREE)} a year) are tax-free.
          {yearly < TAX_FREE && <> You could earn {rs((TAX_FREE - yearly) / 12)} more a month before any tax is due.</>}
        </p>
      </section>
    );
  }
  return (
    <section className="grid gap-3 sm:grid-cols-3" aria-live="polite">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5">
        <div className="text-sm text-emerald-900">Take-home a month</div>
        <div className="text-3xl font-semibold tabular-nums text-emerald-800 sm:text-4xl">{rs(now.takeHome / 12)}</div>
        <div className="mt-1 text-sm text-emerald-900 tabular-nums">{rs(now.takeHome)} a year</div>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <div className="text-sm text-zinc-600">Tax a month</div>
        <div className="text-3xl font-semibold tabular-nums">{rs(now.tax / 12)}</div>
        <div className="mt-1 text-sm text-zinc-600 tabular-nums">{rs(now.tax)} a year, taken from your pay by your employer</div>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <div className="text-sm text-zinc-600">Of every Rs 100 you earn</div>
        <div className="text-3xl font-semibold tabular-nums">Rs {fmt(now.effective * 100, 1)} <span className="text-base font-normal text-zinc-600">goes in tax</span></div>
        <div className="mt-1 text-sm text-zinc-600 tabular-nums">but Rs {fmt(marginal * 100, 0)} of every Rs 100 of a raise: your top slab&apos;s rate</div>
      </div>
    </section>
  );
}

/** The salary as a bar split by slab, linked to a table of the same numbers. */
function Slabs({ yearly }: { yearly: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const rows = parts(yearly);
  const top = rows.findLastIndex((p) => p.income > 0);
  const range = (from: number, to: number | null) =>
    to == null ? `Above ${fmt(from, 0)}` : from === 0 ? `Up to ${fmt(to, 0)}` : `${fmt(from + 1, 0)} to ${fmt(to, 0)}`;

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold">Your salary, slab by slab</h2>
      <p className="mt-0.5 text-sm text-zinc-600">
        Each slab&apos;s rate applies only to the part of your salary inside it, so moving into a higher slab never cuts your take-home pay.
      </p>

      <div className="mt-4 flex h-11 gap-[2px]" aria-hidden>
        {rows.map((p, i) => p.income > 0 && (
          <div
            key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            style={{ flexGrow: p.income, flexBasis: 0 }}
            title={`${pc(p.slab.rate, 0)}: ${rs(p.income)} of your salary, ${rs(p.tax)} tax`}
            className={`${SHADES[i]} min-w-1 first:rounded-l-md last:rounded-r-md transition-opacity ${hover != null && hover !== i ? "opacity-40" : ""}`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-zinc-500">
        <span>Rs 0</span><span className="tabular-nums">{rs(yearly)} a year</span>
      </div>

      <div className="mt-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
              <th className="py-2 pr-3 font-medium">Slab (rupees a year)</th>
              <th className="py-2 pr-3 text-right font-medium">Rate</th>
              <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Your salary in it</th>
              <th className="py-2 text-right font-medium">Tax</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr
                key={i} onMouseEnter={() => p.income > 0 && setHover(i)} onMouseLeave={() => setHover(null)}
                className={`border-b border-zinc-100 tabular-nums ${p.income > 0 ? "" : "text-zinc-400"} ${hover === i ? "bg-zinc-50" : ""}`}
              >
                <td className="py-2 pr-3">
                  <span className="flex items-start gap-2">
                    <span className={`mt-1 h-3 w-3 shrink-0 rounded-sm ${SHADES[i]}`} />
                    <span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {range(p.slab.from, p.slab.to)}
                        {i === top && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">You are here</span>}
                      </span>
                      {p.income > 0 && <span className="block text-xs text-zinc-500 sm:hidden">{rs(p.income)} of your salary</span>}
                    </span>
                  </span>
                </td>
                <td className="py-2 pr-3 text-right">{pc(p.slab.rate, 0)}</td>
                <td className="hidden py-2 pr-3 text-right sm:table-cell">{p.income > 0 ? rs(p.income) : "—"}</td>
                <td className="py-2 text-right whitespace-nowrap">{p.income > 0 ? rs(p.tax) : "—"}</td>
              </tr>
            ))}
            <tr className="font-semibold tabular-nums">
              <td className="py-2 pr-3">Total</td>
              <td className="py-2 pr-3 text-right">{pc(pay(yearly).effective)}</td>
              <td className="hidden py-2 pr-3 text-right sm:table-cell">{rs(yearly)}</td>
              <td className="py-2 text-right whitespace-nowrap">{rs(pay(yearly).tax)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function WhatIfs({ yearly, v, set }: { yearly: number; v: Saved; set: (c: Partial<Saved>) => void }) {
  const now = pay(yearly);
  const tabs: [WhatIf, string][] = [["raise", "A raise"], ["bonus", "A bonus"], ["offer", "A job offer"]];
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold">What if you get…</h2>
      <div className="mt-3 flex gap-1 rounded-lg bg-zinc-100 p-1 text-sm" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={v.whatIf === id} onClick={() => set({ whatIf: id })}
            className={`flex-1 cursor-pointer rounded-md px-2 py-1.5 ${v.whatIf === id ? "bg-white font-medium shadow-sm" : "text-zinc-600"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3" role="tabpanel">
        {v.whatIf === "raise" && (() => {
          const next = pay(yearly * (1 + v.raise / 100));
          const gross = (next.yearly - yearly) / 12;
          const kept = (next.takeHome - now.takeHome) / 12;
          return (
            <>
              <label className="block text-sm">
                <span className="flex justify-between text-zinc-700"><span>Raise</span><b className="tabular-nums">{v.raise}%</b></span>
                <input type="range" min={1} max={100} value={v.raise} onChange={(e) => set({ raise: Number(e.target.value) })} className="mt-2 w-full accent-emerald-600" />
              </label>
              <Result
                big={`+${rs(kept)} a month`}
                line={<>in your pocket, from a raise of {rs(gross)} a month on paper. New take-home: {rs(next.takeHome / 12)} a month.</>}
                keep={kept / gross}
              />
            </>
          );
        })()}

        {v.whatIf === "bonus" && (() => {
          const bonus = parseAmount(v.bonus);
          const tax = bonusTax(yearly, bonus);
          return (
            <>
              <Money label="Bonus (one-off)" value={v.bonus} onChange={(bonus) => set({ bonus })} />
              {bonus > 0 && <Result big={`You keep ${rs(bonus - tax)}`} line={<>of {rs(bonus)}: {rs(tax)} goes in tax, at the rates of the slabs it reaches.</>} keep={(bonus - tax) / bonus} />}
            </>
          );
        })()}

        {v.whatIf === "offer" && (() => {
          const offer = parseAmount(v.offer) * 12;
          const next = pay(offer);
          const diff = (next.takeHome - now.takeHome) / 12;
          return (
            <>
              <Money label="Salary offered, a month" value={v.offer} onChange={(offer) => set({ offer })} />
              {offer > 0 && (
                <div className="rounded-lg bg-zinc-50 p-3 text-sm">
                  <div className={`text-2xl font-semibold tabular-nums ${diff >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                    {diff >= 0 ? "+" : "−"}{rs(Math.abs(diff))} a month
                  </div>
                  <p className="mt-1 text-zinc-700">
                    Take-home {rs(next.takeHome / 12)} a month, against {rs(now.takeHome / 12)} now. On paper it&apos;s {pc(offer / yearly - 1)} more;
                    in your pocket, {pc(now.takeHome ? next.takeHome / now.takeHome - 1 : 0)}.
                  </p>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </section>
  );
}

function Result({ big, line, keep }: { big: string; line: React.ReactNode; keep: number }) {
  return (
    <div className="rounded-lg bg-zinc-50 p-3 text-sm">
      <div className="text-2xl font-semibold tabular-nums text-emerald-700">{big}</div>
      <p className="mt-1 text-zinc-700">{line}</p>
      <div className="mt-3 flex h-2 gap-[2px]" aria-hidden>
        <div className="rounded-l-full bg-emerald-500" style={{ flexGrow: keep, flexBasis: 0 }} />
        <div className="rounded-r-full bg-rose-300" style={{ flexGrow: 1 - keep, flexBasis: 0 }} />
      </div>
      <div className="mt-1 flex justify-between text-xs text-zinc-600 tabular-nums">
        <span>You keep {pc(keep, 0)}</span><span>Tax {pc(1 - keep, 0)}</span>
      </div>
    </div>
  );
}

function Budget({ yearly }: { yearly: number }) {
  const now = pay(yearly);
  const before = pay(yearly, PREVIOUS);
  const saved = (before.tax - now.tax) / 12;
  const cutFrom = PREVIOUS.slabs.find((s, i) => s.rate !== CURRENT.slabs[i]?.rate)?.from ?? 0;
  const widest = Math.max(before.tax, now.tax, 1);
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold">This year&apos;s budget and you</h2>
      <p className="mt-0.5 text-sm text-zinc-600">Your tax a month under {CURRENT.law} ({CURRENT.label}), against {PREVIOUS.law} ({PREVIOUS.label}).</p>
      <dl className="mt-4 space-y-3 text-sm">
        {[[PREVIOUS.label, before.tax, "bg-zinc-300"], [CURRENT.label, now.tax, "bg-rose-400"]].map(([label, tax, shade]) => (
          <div key={label as string}>
            <div className="flex justify-between"><dt className="text-zinc-600">{label}</dt><dd className="font-medium tabular-nums">{rs((tax as number) / 12)}</dd></div>
            <div className="mt-1 h-2 rounded-full bg-zinc-100">
              <div className={`h-2 rounded-full ${shade}`} style={{ width: `${((tax as number) / widest) * 100}%` }} />
            </div>
          </div>
        ))}
      </dl>
      {saved >= 1 ? (
        <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          <div className="text-2xl font-semibold tabular-nums text-emerald-800">{rs(saved)} more a month</div>
          <p className="mt-1">
            stays with you this year: {rs(saved * 12)} over the year.{" "}
            <Link href="/dividends" className="font-medium text-emerald-700 underline-offset-2 hover:underline">See what it could earn in dividend shares →</Link>
          </p>
        </div>
      ) : (
        <p className="mt-4 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700">
          Your tax is the same as last year: the cuts were for salaries above {rs(cutFrom / 12)} a month ({rs(cutFrom)} a year).
        </p>
      )}
    </section>
  );
}

function Money({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="text-zinc-700">{label}</span>
      <span className="mt-1 flex items-center rounded-lg border border-zinc-300 bg-white focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
        <span className="pl-3 text-zinc-500">Rs</span>
        <input type="text" inputMode="decimal" autoComplete="off" placeholder="0" value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,\s]/g, ""))}
          className="w-full min-w-0 rounded-lg bg-transparent px-3 py-2 tabular-nums outline-none" />
      </span>
    </label>
  );
}
