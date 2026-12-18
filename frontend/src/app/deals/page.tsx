import type { Metadata } from "next";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import DealFinder from "@/components/DealFinder";
import { CheckedNote } from "@/components/Sale";
import { bestDeals, salesNow } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Best deals in Pakistan today: biggest discounts",
  description: "The biggest discounts on clothes, shoes and home from Pakistan's favourite brands today, from their own online shops. Filter by women, men, kids, shoes or home.",
  alternates: { canonical: "/deals" },
};

export default async function DealsPage() {
  const [deals, sales] = await Promise.all([bestDeals(60, 800), salesNow()]);
  const brands = (sales?.brands ?? []).filter((b) => b.sale && b.sale.on_sale_items > 0).map((b) => ({ slug: b.slug, name: b.name }));
  return (
    <div className="space-y-5">
      <JsonLd data={breadcrumbLd([["Sales", "/"], ["Best deals", "/deals"]])} />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Best deals today</h1>
        <p className="max-w-2xl text-sm text-zinc-600">The biggest discounts on items in stock, from each brand&apos;s own shop. Tap one to buy it there.</p>
        {sales && <CheckedNote checkedAt={sales.checked_at} />}
      </div>
      {deals ? <DealFinder deals={deals} brands={brands.sort((a, b) => a.name.localeCompare(b.name))} /> : (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">We couldn&apos;t load the deals just now. Please try again in a minute.</p>
      )}
    </div>
  );
}
