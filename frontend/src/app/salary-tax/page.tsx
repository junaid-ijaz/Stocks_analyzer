import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import JsonLd, { breadcrumbLd, faqLd, toolLd } from "@/components/JsonLd";
import SalaryTaxCalculator from "@/components/SalaryTaxCalculator";
import { SlabRates, pc, rs } from "@/components/SalaryTaxParts";
import { MoreTools } from "@/components/ToolCards";
import { fmt } from "@/lib/format";
import { CURRENT, POPULAR_MONTHLY, lakh, parts, pay } from "@/lib/salaryTax";

const TITLE = `Salary tax calculator Pakistan ${CURRENT.label}: take-home pay and tax slabs`;
const DESCRIPTION = `Your income tax and take-home pay a month under the ${CURRENT.law} slabs, slab by slab. See what the budget changed for you, and what a raise, bonus or job offer is worth after tax. Free and private.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/salary-tax" },
};

const FAQ: [string, string][] = [
  ["How is salary tax worked out?", "Your yearly taxable salary is split into slabs, and each slab's rate applies only to the part of your salary inside it. So a raise that moves you into a higher slab is taxed at that rate on the extra only: your take-home pay always goes up."],
  ["Who deducts the tax?", "Your employer takes a twelfth of the year's tax from each month's pay and pays it to the FBR. You still need to file a return each year, which is also how you claim back any tax overpaid."],
  ["What is taxable salary?", "Your pay and allowances, less those that are tax-free. The common one is a medical allowance of up to 10% of basic pay, when your employer doesn't also pay your medical bills."],
  ["Can I pay less tax?", "Tax credits can lower it: for example on donations to approved charities and on contributions to an approved Voluntary Pension Scheme. They are claimed in your yearly return; this calculator doesn't include them."],
  ["Is there a surcharge?", `Not on salary in ${CURRENT.label}. In 2025-26 a 9% surcharge applied to salaried income above Rs 1 crore a year; the calculator includes it in the comparison with last year.`],
];

export default function SalaryTaxPage() {
  return (
    <div className="space-y-6">
      <JsonLd data={[
        toolLd("Salary tax calculator", "/salary-tax", DESCRIPTION),
        faqLd(FAQ),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], ["Salary tax calculator", "/salary-tax"]]),
      ]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Salary tax calculator</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Your income tax and take-home pay for {CURRENT.label}, slab by slab, and what a raise, a bonus or a new job is really worth.
          What you type stays on this device: nothing is sent to us.
        </p>
      </div>

      <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-xl bg-zinc-200/60" />}>
        <SalaryTaxCalculator />
      </Suspense>

      <section aria-labelledby="slabs" className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <h2 id="slabs" className="font-semibold">Salary tax slabs {CURRENT.label}</h2>
        <p className="mt-0.5 text-sm text-zinc-600">
          For salaried people, tax year {CURRENT.label} (1 July {CURRENT.year - 1} to 30 June {CURRENT.year}), as set by the {CURRENT.law}.
          No surcharge applies to salary this year.
        </p>
        <div className="mt-3"><SlabRates /></div>
        <Example yearly={2_400_000} />
      </section>

      <section aria-labelledby="common" className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <h2 id="common" className="font-semibold">Tax on common salaries, {CURRENT.label}</h2>
        <p className="mt-0.5 text-sm text-zinc-600">Take-home pay a month after income tax. Tap a salary for its slab-by-slab breakdown.</p>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {POPULAR_MONTHLY.map((m) => {
            const p = pay(m * 12);
            return (
              <li key={m}>
                <Link href={`/salary-tax/${m}`} className="block rounded-lg border border-zinc-200 px-3 py-2 hover:border-emerald-400">
                  <span className="block text-sm font-medium tabular-nums">Rs {fmt(m, 0)}{lakh(m) && <span className="font-normal text-zinc-500"> · {lakh(m)}</span>}</span>
                  <span className="block text-xs text-zinc-600 tabular-nums">Take-home {rs(p.takeHome / 12)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold">Questions people ask</h2>
        <div className="mt-3 divide-y divide-zinc-100">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-3">
              <summary className="cursor-pointer font-medium marker:text-zinc-400">{q}</summary>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-700">{a}</p>
            </details>
          ))}
        </div>
        <p className="mt-4 text-xs text-zinc-500">
          Slabs for salaried people in the {CURRENT.law}, tax year {CURRENT.label} (July {CURRENT.year - 1} to June {CURRENT.year}). A guide to the
          arithmetic, not tax advice: for your own return, check with the FBR or a tax adviser.
        </p>
      </section>

      <MoreTools current="/salary-tax" />
    </div>
  );
}

/** The table read for one salary, worked from the slabs so it stays right when they change. */
function Example({ yearly }: { yearly: number }) {
  const slab = CURRENT.slabs.findLast((s) => yearly > s.from)!;
  const fixed = parts(slab.from).reduce((sum, p) => sum + p.tax, 0);
  const tax = pay(yearly).tax;
  return (
    <p className="mt-3 text-sm text-zinc-700">
      For example, on {rs(yearly / 12)} a month ({rs(yearly)} a year) the tax is {rs(fixed)} plus {pc(slab.rate, 0)} of the {rs(yearly - slab.from)} above {rs(slab.from)}:
      {" "}{rs(tax)} a year, or {rs(tax / 12)} a month.
    </p>
  );
}
