import type { Metadata } from "next";
import SalaryTaxCalculator from "@/components/SalaryTaxCalculator";
import { CURRENT } from "@/lib/salaryTax";

export const metadata: Metadata = {
  title: `Salary tax calculator Pakistan ${CURRENT.label}: take-home pay and tax slabs`,
  description: `Your income tax and take-home pay a month under the ${CURRENT.law} slabs, slab by slab. See what the budget changed for you, and what a raise, bonus or job offer is worth after tax. Free and private.`,
  alternates: { canonical: "/salary-tax" },
};

const FAQ: [string, React.ReactNode][] = [
  ["How is salary tax worked out?", "Your yearly taxable salary is split into slabs, and each slab's rate applies only to the part of your salary inside it. So a raise that moves you into a higher slab is taxed at that rate on the extra only: your take-home pay always goes up."],
  ["Who deducts the tax?", "Your employer takes a twelfth of the year's tax from each month's pay and pays it to the FBR. You still need to file a return each year, which is also how you claim back any tax overpaid."],
  ["What is taxable salary?", "Your pay and allowances, less those that are tax-free. The common one is a medical allowance of up to 10% of basic pay, when your employer doesn't also pay your medical bills."],
  ["Can I pay less tax?", "Tax credits can lower it: for example on donations to approved charities and on contributions to an approved Voluntary Pension Scheme. They are claimed in your yearly return; this calculator doesn't include them."],
  ["Is there a surcharge?", `Not on salary in ${CURRENT.label}. In 2025-26 a 9% surcharge applied to salaried income above Rs 1 crore a year; the calculator includes it in the comparison with last year.`],
];

export default function SalaryTaxPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Salary tax calculator</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Your income tax and take-home pay for {CURRENT.label}, slab by slab, and what a raise, a bonus or a new job is really worth.
          What you type stays on this device: nothing is sent to us.
        </p>
      </div>

      <SalaryTaxCalculator />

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
    </div>
  );
}
