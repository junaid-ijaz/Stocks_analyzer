import Link from "next/link";
import { MARKET_DATA } from "@/lib/features";
import { fmt } from "@/lib/format";
import { CURRENT, PREVIOUS, marginalRate, parts, pay, type Payslip } from "@/lib/salaryTax";

/**
 * The salary tax results, shared by the calculator (in the browser) and the pages for common
 * salaries (built on the server, so search engines read the figures). No hooks here.
 */

export const TAX_FREE = CURRENT.slabs[1].from;

// Darker for a higher rate; the tax-free slab is grey. One per slab of CURRENT, lowest first.
export const SHADES = ["bg-zinc-200", "bg-rose-100", "bg-rose-200", "bg-rose-300", "bg-rose-400", "bg-rose-500", "bg-rose-600", "bg-rose-700"];

export const rs = (n: number) => `Rs ${fmt(Math.round(n), 0)}`;
export const pc = (n: number, digits = 1) => `${fmt(n * 100, digits)}%`;

/**
 * The answer, first thing: what reaches you each month. `yearly` is the taxable salary; with a
 * payslip (medical allowance, provident fund, EOBI...) the money in hand also takes those into account.
 */
export function Answer({ yearly, slip }: { yearly: number; slip?: Payslip }) {
  const now = pay(yearly);
  const marginal = marginalRate(yearly);
  const gross = slip?.gross ?? yearly / 12;
  const tax = now.tax / 12;
  const deductions = slip ? slip.pf + slip.eobi + slip.other : 0;
  const inHand = slip ? slip.inHand : gross - tax;
  const label = deductions > 0 ? "In your hand a month" : "Take-home a month";
  const after = deductions > 0 ? "after tax and deductions" : null;
  if (now.tax === 0) {
    return (
      <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5" aria-live="polite">
        <div className="text-sm text-emerald-900">{label}</div>
        <div className="text-4xl font-semibold tabular-nums text-emerald-800">{rs(inHand)}</div>
        <p className="mt-2 text-sm text-emerald-900">
          No income tax: salaries up to {rs(TAX_FREE / 12)} a month ({rs(TAX_FREE)} a year) are tax-free.
          {yearly < TAX_FREE && <> You could earn {rs((TAX_FREE - yearly) / 12)} more a month before any tax is due.</>}
          {after && <> Shown {after}.</>}
        </p>
      </section>
    );
  }
  return (
    <section className="grid gap-3 sm:grid-cols-3" aria-live="polite">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5">
        <div className="text-sm text-emerald-900">{label}</div>
        <div className="text-3xl font-semibold tabular-nums text-emerald-800 sm:text-4xl">{rs(inHand)}</div>
        <div className="mt-1 text-sm text-emerald-900 tabular-nums">{after ? `${after}; ${rs(gross - tax)} after tax only` : `${rs(inHand * 12)} a year`}</div>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <div className="text-sm text-zinc-600">Tax a month</div>
        <div className="text-3xl font-semibold tabular-nums">{rs(tax)}</div>
        <div className="mt-1 text-sm text-zinc-600 tabular-nums">{rs(now.tax)} a year, taken from your pay by your employer</div>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <div className="text-sm text-zinc-600">Of every Rs 100 you earn</div>
        <div className="text-3xl font-semibold tabular-nums">Rs {fmt(gross > 0 ? (tax / gross) * 100 : 0, 1)} <span className="text-base font-normal text-zinc-600">goes in tax</span></div>
        <div className="mt-1 text-sm text-zinc-600 tabular-nums">but Rs {fmt(marginal * 100, 0)} of every Rs 100 of a raise: your top slab&apos;s rate</div>
      </div>
    </section>
  );
}

/** The salary as a bar split by slab, linked to a table of the same numbers. */
export function SlabBreakdown({ yearly, hover = null, onHover }: { yearly: number; hover?: number | null; onHover?: (slab: number | null) => void }) {
  // Only in the browser: the server-built pages pass no handler.
  const hoverOn = (i: number) => (onHover ? { onMouseEnter: () => onHover(i), onMouseLeave: () => onHover(null) } : {});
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
            key={i} {...hoverOn(i)}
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
                key={i} {...(p.income > 0 ? hoverOn(i) : {})}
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

export function BudgetCompare({ yearly }: { yearly: number }) {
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
            {MARKET_DATA && <Link href="/dividends" className="font-medium text-emerald-700 underline-offset-2 hover:underline">See what it could earn in dividend shares →</Link>}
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

/** This year's slabs as published: fixed tax plus a rate on the income above the slab's start. */
export function SlabRates() {
  const rows = CURRENT.slabs.map((slab, i) => {
    const fixed = parts(slab.from).reduce((sum, p) => sum + p.tax, 0);
    return { slab, i, fixed };
  });
  const range = (from: number, to: number | null) =>
    to == null ? `Above ${fmt(from, 0)}` : from === 0 ? `Up to ${fmt(to, 0)}` : `${fmt(from + 1, 0)} to ${fmt(to, 0)}`;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
          <th className="py-2 pr-3 font-medium">Taxable salary a year (Rs)</th>
          <th className="hidden py-2 pr-3 font-medium sm:table-cell">A month (Rs)</th>
          <th className="py-2 text-right font-medium">Tax</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ slab, i, fixed }) => (
          <tr key={i} className="border-b border-zinc-100 tabular-nums">
            <td className="py-2 pr-3">
              <span className="flex items-start gap-2">
                <span className={`mt-1 h-3 w-3 shrink-0 rounded-sm ${SHADES[i]}`} />
                {range(slab.from, slab.to)}
              </span>
            </td>
            <td className="hidden py-2 pr-3 text-zinc-600 sm:table-cell">{range(slab.from / 12, slab.to == null ? null : slab.to / 12)}</td>
            <td className="py-2 text-right">
              {slab.rate === 0 ? "None" : fixed > 0 ? <>{rs(fixed)} + {pc(slab.rate, 0)} above {fmt(slab.from, 0)}</> : <>{pc(slab.rate, 0)} above {fmt(slab.from, 0)}</>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
