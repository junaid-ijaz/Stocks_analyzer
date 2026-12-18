import type { Metadata } from "next";
import Link from "next/link";
import JsonLd, { faqLd } from "@/components/JsonLd";
import { CheckedNote, DealGrid } from "@/components/Sale";
import SaleBoard from "@/components/SaleBoard";
import { SITE_URL, bestDeals, salesNow } from "@/lib/seo";

export const metadata: Metadata = {
  title: { absolute: "Sales in Pakistan right now: which brands are on sale · Fairlight Value" },
  description: "Which clothing, shoe and home brands in Pakistan are on sale today, how big the discounts really are and the best deals, from Gul Ahmed, Alkaram, Limelight, Bata, Outfitters and more. Checked every few hours.",
  alternates: { canonical: "/" },
};

export default async function Home() {
  const [sales, deals] = await Promise.all([salesNow(), bestDeals(3, 12)]);
  const brands = sales?.brands ?? [];
  const onSale = brands.filter((b) => b.sale?.status === "sale");
  const biggest = onSale[0]; // the API lists the biggest discount first

  const faq: [string, string][] = [
    [
      "Which brands are on sale in Pakistan right now?",
      onSale.length
        ? `${onSale.length} of the ${brands.length} brands we follow are on sale: ${onSale.map((b) => `${b.name} (up to ${b.sale!.max_off}% off)`).join(", ")}.`
        : "None of the brands we follow is on sale right now. We check every few hours, so look again soon.",
    ],
    [
      "How do you know a brand is on sale?",
      "We read each brand's own online shop every few hours and compare every product's price with its original price. A brand counts as on sale when it has marked down at least 20 products and at least a tenth of its shop. Fewer than that is shown as a few markdowns.",
    ],
    [
      "Is \"up to 70% off\" the real discount?",
      "It's the biggest discount we found on an item in stock. Most items are usually reduced by less, so each brand also shows its typical discount: the middle of all its reductions.",
    ],
    [
      "When are the big sales in Pakistan?",
      "Most clothing brands hold their biggest sales at the end of each season: winter sales from December into January, and summer sales from July into August. Many also run sales around 11.11, White Friday in November, and before the Eids.",
    ],
  ];

  return (
    <div className="space-y-10">
      <JsonLd data={[
        faqLd(faq),
        ...(onSale.length ? [{
          "@type": "ItemList",
          name: "Brands on sale in Pakistan right now",
          itemListElement: onSale.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: `${b.name} sale`, url: `${SITE_URL}/brands/${b.slug}` })),
        }] : []),
      ]} />

      <section className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Which brands are on sale right now?</h1>
        <p className="max-w-2xl text-zinc-600">
          {sales == null
            ? "We couldn't load the latest sales just now. Please try again in a minute."
            : biggest
              ? <>{onSale.length} of {brands.length} brands are on sale today. The biggest: <b className="font-semibold text-zinc-900">up to {biggest.sale!.max_off}% off at {biggest.name}</b>. Straight from each brand&apos;s own prices, checked every few hours.</>
              : <>None of the {brands.length} brands we follow is on sale right now. We check every few hours.</>}
        </p>
        {sales && <CheckedNote checkedAt={sales.checked_at} />}
      </section>

      {brands.length > 0 && <SaleBoard brands={brands} />}

      {deals && deals.length > 0 && (
        <section aria-labelledby="deals" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 id="deals" className="text-lg font-semibold">Biggest discounts today</h2>
              <p className="text-sm text-zinc-600">A few from each brand, so one shop can&apos;t fill the list.</p>
            </div>
            <Link href="/deals" className="shrink-0 text-sm font-medium text-emerald-700 hover:text-emerald-800">All deals →</Link>
          </div>
          <DealGrid deals={deals} />
        </section>
      )}

      <section className="rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold">Questions people ask</h2>
        <div className="mt-3 divide-y divide-zinc-100">
          {faq.map(([q, a]) => (
            <details key={q} className="py-3">
              <summary className="cursor-pointer font-medium marker:text-zinc-400">{q}</summary>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-700">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
