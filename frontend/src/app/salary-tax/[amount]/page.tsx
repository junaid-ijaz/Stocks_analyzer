import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd, { breadcrumbLd, faqLd } from "@/components/JsonLd";
import { Answer, BudgetCompare, SlabBreakdown, TAX_FREE, pc, rs } from "@/components/SalaryTaxParts";
import ShareButton from "@/components/ShareButton";
import { MoreTools } from "@/components/ToolCards";
import { fmt } from "@/lib/format";
import { CURRENT, POPULAR_MONTHLY, PREVIOUS, lakh, marginalRate, parseMonthly, pay } from "@/lib/salaryTax";

/**
 * One page per monthly salary: "tax on 1 lakh salary" is what people search for. The common
 * salaries are built ahead and listed in the sitemap; any other amount (from a shared link) is
 * built when first opened and kept out of search results, so there's never a flood of near-copies.
 */

export function generateStaticParams() {
  return POPULAR_MONTHLY.map((m) => ({ amount: String(m) }));
}

/** Where this year's cuts start: the first slab whose rate changed. */
const CUT_FROM = PREVIOUS.slabs.find((s, i) => s.rate !== CURRENT.slabs[i]?.rate)?.from ?? 0;

function words(monthly: number) {
  const said = lakh(monthly);
  return `Rs ${fmt(monthly, 0)}${said ? ` (${said})` : ""}`;
}

/** The answer in one sentence: the page's description, its first line and its first FAQ answer. */
function answer(monthly: number) {
  const p = pay(monthly * 12);
  return p.tax === 0
    ? `A salary of Rs ${fmt(monthly, 0)} a month (Rs ${fmt(monthly * 12, 0)} a year) pays no income tax in ${CURRENT.label}: salaries up to ${rs(TAX_FREE / 12)} a month are tax-free. Take-home pay is the full ${rs(monthly)}.`
    : `On a salary of Rs ${fmt(monthly, 0)} a month (Rs ${fmt(monthly * 12, 0)} a year), income tax in ${CURRENT.label} is ${rs(p.tax / 12)} a month (${rs(p.tax)} a year), so take-home pay is ${rs(p.takeHome / 12)} a month.`;
}

export async function generateMetadata({ params }: PageProps<"/salary-tax/[amount]">): Promise<Metadata> {
  const monthly = parseMonthly((await params).amount);
  if (monthly == null) return {};
  return {
    title: `Tax on ${words(monthly)} salary a month in Pakistan ${CURRENT.label}`,
    description: `${answer(monthly)} See it slab by slab, and against last year.`,
    alternates: { canonical: `/salary-tax/${monthly}` },
    robots: POPULAR_MONTHLY.includes(monthly) ? undefined : { index: false, follow: true },
  };
}

export default async function SalaryPage({ params }: PageProps<"/salary-tax/[amount]">) {
  const monthly = parseMonthly((await params).amount);
  if (monthly == null) notFound();

  const yearly = monthly * 12;
  const now = pay(yearly);
  const before = pay(yearly, PREVIOUS);
  const saved = (before.tax - now.tax) / 12;
  const nearby = POPULAR_MONTHLY.filter((m) => m !== monthly).sort((a, b) => Math.abs(a - monthly) - Math.abs(b - monthly)).slice(0, 6).sort((a, b) => a - b);

  const faq: [string, string][] = [
    [`How much tax is due on a ${words(monthly)} salary in Pakistan?`, answer(monthly)],
    [
      `What rate applies to a raise on ${words(monthly)}?`,
      now.tax === 0
        ? `None until your salary passes ${rs(TAX_FREE / 12)} a month. Above that, the first slab's rate is ${pc(CURRENT.slabs[1].rate, 0)}.`
        : `${pc(marginalRate(yearly), 0)}: each extra rupee falls in your top slab, so of each Rs 100 added to your pay, Rs ${fmt(marginalRate(yearly) * 100, 0)} goes in tax. Overall you pay ${pc(now.effective)} of your salary.`,
    ],
    [
      `Is the tax on ${words(monthly)} lower than last year?`,
      saved >= 1
        ? `Yes: ${rs(saved)} a month less than in ${PREVIOUS.label} (${rs(before.tax / 12)} then, ${rs(now.tax / 12)} now), ${rs(saved * 12)} over the year.`
        : `No, it is the same as in ${PREVIOUS.label}: the ${CURRENT.law} cut rates only on salaries above ${rs(CUT_FROM)} a year.`,
    ],
  ];

  return (
    <div className="space-y-4">
      <JsonLd data={[
        faqLd(faq),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], ["Salary tax calculator", "/salary-tax"], [`Rs ${fmt(monthly, 0)} a month`, `/salary-tax/${monthly}`]]),
      ]} />

      <nav aria-label="Breadcrumb" className="text-sm text-zinc-500">
        <Link href="/tools" className="hover:text-emerald-700">Tools</Link>
        <span className="px-1.5">›</span>
        <Link href="/salary-tax" className="hover:text-emerald-700">Salary tax calculator</Link>
      </nav>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tax on a {words(monthly)} salary, {CURRENT.label}</h1>
        <p className="mt-1 max-w-3xl text-zinc-700">{answer(monthly)}</p>
      </div>

      <Answer yearly={yearly} />

      <div className="flex flex-wrap gap-2">
        <Link href={`/salary-tax?salary=${monthly}`} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
          Try a raise, bonus or job offer →
        </Link>
        <ShareButton
          path={`/salary-tax/${monthly}`}
          title={`Tax on Rs ${fmt(monthly, 0)} salary`}
          text={`${words(monthly)} a month: take-home ${rs(now.takeHome / 12)} after tax in ${CURRENT.label}.`}
        />
      </div>

      {yearly > 0 && <SlabBreakdown yearly={yearly} />}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold">If you get a raise</h2>
          <p className="mt-0.5 text-sm text-zinc-600">Take-home a month after a raise on {rs(monthly)}, and how much of the raise you keep.</p>
          <table className="mt-3 w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
                <th className="py-2 font-medium">Raise</th>
                <th className="py-2 text-right font-medium">New salary</th>
                <th className="py-2 text-right font-medium">Take-home</th>
                <th className="py-2 text-right font-medium">You keep</th>
              </tr>
            </thead>
            <tbody>
              {[0.1, 0.2, 0.3, 0.5].map((r) => {
                const next = pay(yearly * (1 + r));
                return (
                  <tr key={r} className="border-b border-zinc-100">
                    <td className="py-2">{pc(r, 0)}</td>
                    <td className="py-2 text-right">{rs(next.yearly / 12)}</td>
                    <td className="py-2 text-right">{rs(next.takeHome / 12)}</td>
                    <td className="py-2 text-right">{pc((next.takeHome - now.takeHome) / (next.yearly - yearly), 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <BudgetCompare yearly={yearly} />
      </div>

      <section aria-labelledby="nearby" className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <h2 id="nearby" className="font-semibold">Tax on salaries near {rs(monthly)}</h2>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {nearby.map((m) => (
            <li key={m}>
              <Link href={`/salary-tax/${m}`} className="block rounded-lg border border-zinc-200 px-3 py-2 hover:border-emerald-400">
                <span className="block text-sm font-medium tabular-nums">Rs {fmt(m, 0)}</span>
                <span className="block text-xs text-zinc-600 tabular-nums">Take-home {rs(pay(m * 12).takeHome / 12)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-zinc-500">Or type any salary in the <Link href="/salary-tax" className="text-emerald-700 hover:underline">calculator</Link>.</p>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold">Questions people ask</h2>
        <div className="mt-3 divide-y divide-zinc-100">
          {faq.map(([q, a]) => (
            <div key={q} className="py-3">
              <h3 className="font-medium">{q}</h3>
              <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-700">{a}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-zinc-500">
          Slabs for salaried people in the {CURRENT.law}, on taxable salary (after tax-free allowances). A guide to the arithmetic, not tax
          advice: for your own return, check with the FBR or a tax adviser.
        </p>
      </section>

      <MoreTools current="/salary-tax" />
    </div>
  );
}
