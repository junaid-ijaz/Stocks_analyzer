import type { Metadata } from "next";
import Link from "next/link";
import JsonLd, { faqLd } from "@/components/JsonLd";
import { CAPS, CheckedNote, DealGrid, Faq, SectionHead } from "@/components/Sale";
import SaleBoard from "@/components/SaleBoard";
import { day, fmt } from "@/lib/format";
import { SITE_URL, bestDeals, salesNow } from "@/lib/seo";
import { season } from "@/lib/topics";

export async function generateMetadata(): Promise<Metadata> {
  const sales = await salesNow();
  const onSale = (sales?.brands ?? []).filter((b) => b.sale?.status === "sale");
  const when = season(sales?.checked_at);
  return {
    title: { absolute: `${when ? `${when} in Pakistan` : "Sales in Pakistan"}: brands on sale now · Fairlight Value` },
    description: `${onSale.length ? `${onSale.length} brands on sale now, up to ${Math.max(...onSale.map((b) => b.sale!.max_off))}% off: ` : ""}which clothing brands in Pakistan are on sale today, how big the discounts really are and the best deals, from Gul Ahmed, J., Sana Safinaz, Limelight, Outfitters and ${sales ? sales.brands.length - 5 : "dozens of"} more brands. Checked every few hours.`,
    alternates: { canonical: "/" },
  };
}

export default async function Home() {
  const [sales, deals] = await Promise.all([salesNow(), bestDeals(3, 12)]);
  const brands = sales?.brands ?? [];
  const onSale = brands.filter((b) => b.sale?.status === "sale");
  const biggest = onSale[0]; // the API lists the biggest discount first
  const pieces = onSale.reduce((n, b) => n + b.sale!.on_sale_items, 0);

  const faq: [string, string][] = [
    [
      "Which brands are on sale in Pakistan right now?",
      onSale.length
        ? `${onSale.length} of the ${brands.length} brands we follow are on sale: ${onSale.map((b) => `${b.name} (up to ${b.sale!.max_off}% off)`).join(", ")}.`
        : "None of the brands we follow is on sale right now. We check every few hours, so look again soon.",
    ],
    [
      "How do you know a brand is on sale?",
      "We read each brand's own online shop every few hours and compare every product's price with its original price. A brand counts as on sale when it has marked down at least 20 pieces and at least a tenth of its shop. Fewer than that is shown as a few markdowns.",
    ],
    [
      "Is \"up to 70% off\" the real discount?",
      "It's the biggest discount we found on a piece in stock. Most pieces are usually reduced by less, so each brand also shows its typical discount: the middle of all its reductions.",
    ],
    [
      "When are the big sales in Pakistan?",
      "Most clothing brands hold their biggest sales at the end of each season: winter sales from December into January, and summer sales from July into August. Many also run sales around 11.11, White Friday in November, and before the Eids.",
    ],
  ];

  return (
    <div className="space-y-24">
      <JsonLd data={[
        faqLd(faq),
        ...(onSale.length ? [{
          "@type": "ItemList",
          name: "Brands on sale in Pakistan right now",
          itemListElement: onSale.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: `${b.name} sale`, url: `${SITE_URL}/brands/${b.slug}` })),
        }] : []),
      ]} />

      <section className="rise grid items-end gap-12 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <div className={`${CAPS} text-gold`}>{season(sales?.checked_at) ?? "The sales edit"}{sales?.checked_at ? ` · ${day(sales.checked_at)}` : ""}</div>
          <h1 className="mt-5 font-display text-5xl font-light leading-[1.02] tracking-tight text-balance sm:text-6xl lg:text-7xl">
            Which brands are on sale <em className="font-normal text-sale">right now</em>?
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
            {sales == null
              ? "We couldn't load the latest sales just now. Please try again in a minute."
              : "The real discounts from Pakistan's favourite brands, read from their own shops every few hours. Not the banner: the prices."}
          </p>
          {sales && <CheckedNote checkedAt={sales.checked_at} className="mt-4" />}
        </div>

        {sales && (
          <dl className="grid grid-cols-3 divide-x divide-line border-y border-line py-6 lg:mb-2">
            <Stat label="Brands on sale" value={`${onSale.length}`} small={`of ${brands.length}`} />
            <Stat label="Biggest discount" value={biggest ? `${biggest.sale!.max_off}%` : "—"} small={biggest?.name} accent />
            <Stat label="Pieces reduced" value={pieces >= 10000 ? `${Math.round(pieces / 1000)}k` : fmt(pieces, 0)} small="in stock" />
          </dl>
        )}
      </section>

      {brands.length > 0 && <SaleBoard brands={brands} elsewhere={sales?.elsewhere} cities={sales?.cities} />}

      {deals && deals.length > 0 && (
        <section aria-labelledby="deals">
          <SectionHead id="deals" eyebrow="Handpicked by the numbers" title="The deepest cuts today">
            <Link href="/deals" className="group text-sm font-medium text-ink">
              All deals <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </SectionHead>
          <DealGrid deals={deals} />
        </section>
      )}

      <Faq faq={faq} />
    </div>
  );
}

function Stat({ label, value, small, accent }: { label: string; value: string; small?: string; accent?: boolean }) {
  return (
    <div className="px-4 first:pl-0 last:pr-0 sm:px-6">
      <dt className={`${CAPS} text-faint`}>{label}</dt>
      <dd className={`mt-3 font-display text-4xl font-light tabular-nums tracking-tight sm:text-5xl ${accent ? "text-sale" : "text-ink"}`}>{value}</dd>
      {small && <dd className="mt-1 truncate text-xs text-muted">{small}</dd>}
    </div>
  );
}
