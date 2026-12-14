"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fmt } from "@/lib/format";
import { CURRENT, MEDICAL_EXEMPT_SHARE, MONTHLY_LIMITS, bonusTax, lakh, parseMonthly, pay, payslip, yearlyTax, type Payslip } from "@/lib/salaryTax";
import { Answer, BudgetCompare, SlabBreakdown, pc, rs } from "./SalaryTaxParts";
import ShareButton from "./ShareButton";
import { parseAmount } from "@/lib/zakat";

/**
 * Salary tax calculator. The salary typed stays in this browser (localStorage): nothing is sent to us.
 * Answer first (take-home a month), then how the salary fills the slabs, what this year's budget
 * changed, and what a raise, bonus or job offer is worth after tax.
 */

type Period = "month" | "year";
type WhatIf = "raise" | "bonus" | "offer";
type Saved = {
  amount: string; period: Period; whatIf: WhatIf; raise: number; bonus: string; offer: string;
  // Payslip details, all optional and monthly: they make "in hand" exact.
  details: boolean; basic: string; medical: string; pfMode: "pct" | "rs"; pf: string; eobi: string; other: string;
};

const KEY = "salary-tax-v1";
const EMPTY: Saved = {
  amount: "", period: "month", whatIf: "raise", raise: 10, bonus: "", offer: "",
  details: false, basic: "", medical: "", pfMode: "pct", pf: "", eobi: "", other: "",
};
const NO_DETAILS = { basic: "", medical: "", pf: "", eobi: "", other: "" };
const QUICK = [50_000, 100_000, 200_000, 500_000];

function load(linked: number | null): Saved {
  let saved: Saved = EMPTY;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (stored && typeof stored === "object") saved = { ...EMPTY, ...stored };
  } catch {
    // nothing saved, or unreadable: start empty
  }
  // Opened from a salary's own page (/salary-tax?salary=100000): start from that salary.
  return linked ? { ...saved, amount: fmt(linked, 0), period: "month" } : saved;
}

const noSubscribe = () => () => {};

/** Rendered in the browser only, as what was saved lives there. */
export default function SalaryTaxCalculator() {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  // Next's own copy of the address: on an in-site link, location.search isn't updated yet at first render.
  const linked = parseMonthly(useSearchParams().get("salary") ?? "");
  if (!mounted) return <div className="h-[32rem] animate-pulse rounded-xl bg-zinc-200/60" />;
  return <Calculator key={linked ?? "saved"} linked={linked} />;
}

function Calculator({ linked }: { linked: number | null }) {
  const [v, setV] = useState<Saved>(() => load(linked));
  const set = (change: Partial<Saved>) => setV((old) => ({ ...old, ...change }));

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(v));
  }, [v]);

  const typed = parseAmount(v.amount);
  const grossYearly = v.period === "month" ? typed * 12 : typed;
  const slip = payslip({
    gross: grossYearly / 12,
    basic: parseAmount(v.basic),
    medical: parseAmount(v.medical),
    pf: { mode: v.pfMode, value: parseAmount(v.pf) },
    eobi: parseAmount(v.eobi),
    other: parseAmount(v.other),
  });
  const yearly = slip.taxable * 12; // what the slabs apply to: gross less the tax-free medical allowance
  const hasDetails = [v.basic, v.medical, v.pf, v.eobi, v.other].some((x) => parseAmount(x) > 0);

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
          Your gross salary: all your pay before tax and deductions. Tax year {CURRENT.label} (July {CURRENT.year - 1} to June {CURRENT.year}), {CURRENT.law}.
        </p>

        <PayslipDetails v={v} set={set} slip={slip} />
      </section>

      {grossYearly > 0 && (
        <>
          <Answer yearly={yearly} slip={hasDetails ? slip : undefined} />
          {hasDetails && <PayslipSummary slip={slip} />}
          <ShareResult yearly={grossYearly} />
          {yearly > 0 && <Slabs yearly={yearly} />}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <WhatIfs yearly={grossYearly} exempt={slip.exemptMedical * 12} v={v} set={set} />
            <BudgetCompare yearly={yearly} />
          </div>
        </>
      )}
      {grossYearly === 0 && (
        <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">Type your salary, or pick one above, to see your tax.</p>
      )}
    </div>
  );
}

/** `yearly` is gross; `exempt` the tax-free medical allowance for the year, which stays as it is. */
function WhatIfs({ yearly, exempt, v, set }: { yearly: number; exempt: number; v: Saved; set: (c: Partial<Saved>) => void }) {
  // Take-home (gross less tax) on a gross salary, the medical allowance's tax-free part left out of the tax.
  const after = (gross: number) => gross - pay(Math.max(0, gross - exempt)).tax;
  const now = { yearly, takeHome: after(yearly) };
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
          const raised = yearly * (1 + v.raise / 100);
          const next = { yearly: raised, takeHome: after(raised) };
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
          const tax = bonusTax(Math.max(0, yearly - exempt), bonus);
          return (
            <>
              <Money label="Bonus (one-off)" value={v.bonus} onChange={(bonus) => set({ bonus })} />
              {bonus > 0 && <Result big={`You keep ${rs(bonus - tax)}`} line={<>of {rs(bonus)}: {rs(tax)} goes in tax, at the rates of the slabs it reaches.</>} keep={(bonus - tax) / bonus} />}
            </>
          );
        })()}

        {v.whatIf === "offer" && (() => {
          const offer = parseAmount(v.offer) * 12;
          const next = { yearly: offer, takeHome: after(offer) };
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

/** The breakdown, with a bar segment and its table row lit together on hover. */
function Slabs({ yearly }: { yearly: number }) {
  const [hover, setHover] = useState<number | null>(null);
  return <SlabBreakdown yearly={yearly} hover={hover} onHover={setHover} />;
}

/** A link to this salary's own page, which shows the same answer: for WhatsApp and the rest. */
function ShareResult({ yearly }: { yearly: number }) {
  const monthly = Math.round(yearly / 12);
  if (monthly < MONTHLY_LIMITS.min || monthly > MONTHLY_LIMITS.max) return null;
  const said = lakh(monthly);
  const takeHome = pay(monthly * 12).takeHome / 12;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-600">
      <span>Showing someone? Share this salary&apos;s answer: only the salary goes in the link.</span>
      <ShareButton
        path={`/salary-tax/${monthly}`}
        title={`Tax on Rs ${fmt(monthly, 0)} salary`}
        text={`Rs ${fmt(monthly, 0)}${said ? ` (${said})` : ""} a month: take-home ${rs(takeHome)} after tax in ${CURRENT.label}.`}
        label="Share result"
      />
    </div>
  );
}

/** Optional payslip lines, folded away: most people only want the tax. All amounts a month. */
function PayslipDetails({ v, set, slip }: { v: Saved; set: (c: Partial<Saved>) => void; slip: Payslip }) {
  const filled = [v.basic, v.medical, v.pf, v.eobi, v.other].filter((x) => parseAmount(x) > 0).length;
  return (
    <div className="mt-4 border-t border-zinc-100 pt-3">
      <button type="button" onClick={() => set({ details: !v.details })} aria-expanded={v.details}
        className="flex w-full cursor-pointer items-center justify-between gap-3 text-left">
        <span>
          <span className="text-sm font-medium text-zinc-900">Payslip details <span className="font-normal text-zinc-500">(optional)</span></span>
          <span className="block text-xs text-zinc-500">Medical allowance, provident fund, EOBI: for your exact money in hand{filled > 0 ? ` · ${filled} added` : ""}</span>
        </span>
        <svg aria-hidden viewBox="0 0 20 20" className={`h-5 w-5 shrink-0 text-zinc-500 transition-transform ${v.details ? "rotate-180" : ""}`} fill="currentColor">
          <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" />
        </svg>
      </button>

      {v.details && (
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Basic salary" value={v.basic} onChange={(basic) => set({ basic })}
              hint="From your payslip. Needed for the medical allowance limit and a provident fund in %." />
            <Field label="Medical allowance" value={v.medical} onChange={(medical) => set({ medical })}
              hint={`Part of your gross pay. Tax-free up to ${MEDICAL_EXEMPT_SHARE * 100}% of basic salary, if your employer doesn't also pay your medical bills.`}
              warn={slip.medicalNeedsBasic ? "Add your basic salary to work out the tax-free part." : undefined}
              good={slip.exemptMedical > 0 ? `${rs(slip.exemptMedical)} of it is tax-free.` : undefined} />
            <div className="block text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-700">Provident fund, your share</span>
                <span className="flex rounded-md border border-zinc-300 p-0.5 text-xs" role="radiogroup" aria-label="Provident fund given as">
                  {([["pct", "% of basic"], ["rs", "Rs"]] as const).map(([mode, label]) => (
                    <button key={mode} type="button" role="radio" aria-checked={v.pfMode === mode} onClick={() => set({ pfMode: mode, pf: "" })}
                      className={`cursor-pointer rounded px-2 py-0.5 ${v.pfMode === mode ? "bg-zinc-800 text-white" : "text-zinc-600"}`}>
                      {label}
                    </button>
                  ))}
                </span>
              </div>
              <Field label="" aria="Provident fund, your share" unit={v.pfMode === "pct" ? "%" : "Rs"} value={v.pf} onChange={(pf) => set({ pf })}
                hint={v.pfMode === "pct" ? `Often 8.33% or 10% of basic. ${slip.pf > 0 ? `That's ${rs(slip.pf)}. ` : ""}Comes out of your pay; it doesn't change your tax.` : "Comes out of your pay; it doesn't change your tax."}
                warn={slip.pfNeedsBasic ? "Add your basic salary, or enter the amount in Rs." : undefined} />
            </div>
            <Field label="EOBI, your share" value={v.eobi} onChange={(eobi) => set({ eobi })} hint="Usually a few hundred rupees: see your payslip. It doesn't change your tax." />
            <Field label="Other deductions" value={v.other} onChange={(other) => set({ other })} hint="Loan repayments, insurance and the like. They don't change your tax." />
          </div>
          {filled > 0 && (
            <button type="button" onClick={() => set(NO_DETAILS)} className="cursor-pointer text-xs text-zinc-500 hover:text-rose-700">Clear payslip details</button>
          )}
        </div>
      )}
    </div>
  );
}

/** The month's pay as a payslip: from gross to what reaches the bank. */
function PayslipSummary({ slip }: { slip: Payslip }) {
  const withoutExemption = yearlyTax(slip.gross * 12) / 12;
  const saved = withoutExemption - slip.tax;
  const rows: [string, number, string?][] = [
    ["Income tax", slip.tax],
    ["Provident fund, your share", slip.pf, "still yours: saved in your fund"],
    ["EOBI", slip.eobi],
    ["Other deductions", slip.other],
  ];
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold">Your payslip, a month</h2>
      <dl className="mt-3 text-sm tabular-nums">
        <div className="flex justify-between py-1.5"><dt className="text-zinc-700">Gross pay</dt><dd className="font-medium">{rs(slip.gross)}</dd></div>
        {rows.filter(([, amount]) => amount > 0.5).map(([label, amount, note]) => (
          <div key={label} className="flex justify-between gap-3 border-t border-zinc-100 py-1.5">
            <dt className="text-zinc-700">{label}{note && <span className="block text-xs text-zinc-500">{note}</span>}</dt>
            <dd className="text-rose-700">− {rs(amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t-2 border-zinc-200 pt-2 text-base font-semibold">
          <dt>In your hand</dt><dd className="text-emerald-700">{rs(slip.inHand)}</dd>
        </div>
      </dl>
      {saved >= 1 && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {rs(slip.exemptMedical)} of your medical allowance is tax-free, which saves you {rs(saved)} in tax a month.
        </p>
      )}
    </section>
  );
}

function Field({ label, aria, value, onChange, hint, warn, good, unit = "Rs" }: {
  label: string; aria?: string; value: string; onChange: (v: string) => void; hint?: string; warn?: string; good?: string; unit?: "Rs" | "%";
}) {
  return (
    <label className="block text-sm">
      {label && <span className="text-zinc-700">{label} <span className="text-xs text-zinc-400">a month</span></span>}
      <span className={`mt-1 flex items-center rounded-lg border bg-white focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 ${warn ? "border-amber-400" : "border-zinc-300"}`}>
        {unit === "Rs" && <span className="pl-3 text-zinc-500">Rs</span>}
        <input type="text" inputMode="decimal" autoComplete="off" placeholder="0" value={value} aria-label={aria}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,\s]/g, ""))}
          className="w-full min-w-0 rounded-lg bg-transparent px-3 py-2 tabular-nums outline-none" />
        {unit === "%" && <span className="pr-3 text-zinc-500">%</span>}
      </span>
      {warn && <span className="mt-1 block text-xs text-amber-800">{warn}</span>}
      {good && <span className="mt-1 block text-xs text-emerald-700">{good}</span>}
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}
