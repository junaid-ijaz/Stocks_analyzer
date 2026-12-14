import type { Metadata } from "next";
import { MARKET_DATA } from "@/lib/features";
import Link from "next/link";
import JsonLd, { breadcrumbLd, faqLd, toolLd } from "@/components/JsonLd";
import { MoreTools } from "@/components/ToolCards";
import ZakatCalculator from "@/components/ZakatCalculator";

const DESCRIPTION = `Work out your zakat in rupees: cash, gold, silver, PSX shares${MARKET_DATA ? " at today's prices" : ""}, investments and debts, with the silver or gold nisab. Free, private: nothing you type leaves your device.`;

const FAQ: [string, string][] = [
  ["How much is zakat?", "2.5% of the wealth you have held for a full lunar (Islamic) year, once that wealth, after debts due now, is at least the nisab."],
  ["What is the nisab?", "The minimum wealth on which zakat is due: the value of 52.5 tola (612.36 g) of silver or 7.5 tola (87.48 g) of gold. Silver is the usual choice in Pakistan when you own a mix of cash, gold and other wealth. Prices change daily: the calculator fills in today's world price per tola, and you can change it to your local market's rate."],
  ["How is zakat on shares worked out?", `It depends on why you hold them. Shares bought to sell at a profit: 2.5% of their full market value. Shares held for dividends: many scholars say zakat is due only on your part of the company's zakatable assets (its cash, money owed to it and stock for sale), not its buildings and machines. If you don't know that part, paying on the full value is the safe choice. The calculator does both${MARKET_DATA ? ", at today's PSX prices" : ""}.`],
  ["What doesn't count?", "Your home, car, furniture and other things for personal use. Business buildings and machines don't count either, only stock held for sale."],
  ["What about zakat deducted by my bank?", "If zakat was deducted at source this year, from a savings account or fund, enter it in step 5 so you don't pay twice on the same wealth."],
];

export const metadata: Metadata = {
  title: "Zakat calculator Pakistan, with shares on the PSX",
  description: DESCRIPTION,
  alternates: { canonical: "/zakat" },
};

export default function ZakatPage() {
  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <JsonLd data={[
        toolLd("Zakat calculator", "/zakat", DESCRIPTION),
        faqLd(FAQ),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], ["Zakat calculator", "/zakat"]]),
      ]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Zakat calculator</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Add up what you own, take off what you owe now, and see the zakat due. {MARKET_DATA ? "Shares on the Pakistan Stock Exchange are valued at today's prices." : "Gold and silver are filled in at today's prices."} What you type stays on this device: nothing is sent to us.
        </p>
      </div>

      <ZakatCalculator />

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
          A guide to the arithmetic, following commonly held rulings; it is not a religious ruling. For your own situation, ask a scholar you trust.
          See which companies are <Link href="/" className="text-emerald-700 hover:underline">Shariah compliant</Link> on the market page.
        </p>
      </section>

      <MoreTools current="/zakat" />
    </div>
  );
}
