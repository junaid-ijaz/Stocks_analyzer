import type { Metadata } from "next";
import DealFinder from "@/components/DealFinder";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import { CAPS, CheckedNote } from "@/components/Sale";
import { bestDeals, salesNow } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Best deals in Pakistan today: biggest discounts",
  description: "The biggest discounts on clothes from Pakistan's favourite brands today, from their own online shops. Filter by women, men or kids.",
  alternates: { canonical: "/deals" },
};

export default async function DealsPage() {
  const [deals, sales] = await Promise.all([bestDeals(60, 800), salesNow()]);
  const brands = (sales?.brands ?? []).filter((b) => b.sale && b.sale.on_sale_items > 0).map((b) => ({ slug: b.slug, name: b.name, kind: b.kind }));
  return (
    <div className="space-y-10">
      <JsonLd data={breadcrumbLd([["Sales", "/"], ["Best deals", "/deals"]])} />
      <header className="rise max-w-3xl">
        <div className={`${CAPS} text-gold`}>Best deals</div>
        <h1 className="mt-5 font-display text-5xl font-light leading-[1.02] tracking-tight sm:text-6xl">
          The deepest cuts, <em className="font-normal text-sale">all in one place</em>
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">The biggest discounts on pieces in stock, from every brand. Tap one to buy it in the brand&apos;s own shop.</p>
        {sales && <CheckedNote checkedAt={sales.checked_at} className="mt-4" />}
      </header>
      {deals ? <DealFinder deals={deals} brands={brands.sort((a, b) => a.name.localeCompare(b.name))} /> : (
        <p className="rounded-2xl border border-line bg-surface p-8 text-muted">We couldn&apos;t load the deals just now. Please try again in a minute.</p>
      )}
    </div>
  );
}
