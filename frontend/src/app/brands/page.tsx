import type { Metadata } from "next";
import Link from "next/link";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import { CAPS, CheckedNote } from "@/components/Sale";
import { SITE_URL, salesNow } from "@/lib/seo";
import SuggestBrand from "@/components/SuggestBrand";

export const metadata: Metadata = {
  title: "All clothing brands in Pakistan A–Z: which are on sale",
  description: "Every Pakistani clothing brand we follow, from Afrozeh to Zeen, with whether each is on sale right now and how big the discount is. High-street, designer, menswear and kids' brands.",
  alternates: { canonical: "/brands" },
};

type Entry = { slug: string; name: string; note: string; sale: boolean };

/** Every brand on one page, A to Z: a way in for people, and for search engines to find every brand page. */
export default async function BrandsPage() {
  const sales = await salesNow();
  const entries: Entry[] = [
    ...(sales?.brands ?? []).map((b) => ({
      slug: b.slug, name: b.name, sale: b.sale?.status === "sale",
      note: b.sale?.status === "sale" ? `Up to ${b.sale.max_off}% off` : b.sale?.status === "few" ? "A few markdowns" : b.sale ? "Full price" : "Checking",
    })),
    ...(sales?.elsewhere ?? []).map((e) => ({ slug: e.slug, name: e.name, sale: false, note: "Visit their shop" })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const letter = /[a-z]/i.test(e.name[0]) ? e.name[0].toUpperCase() : "#";
    groups.set(letter, [...(groups.get(letter) ?? []), e]);
  }
  const onSale = entries.filter((e) => e.sale).length;

  return (
    <div className="space-y-14">
      <JsonLd data={[
        breadcrumbLd([["Sales", "/"], ["All brands", "/brands"]]),
        { "@type": "ItemList", name: "Clothing brands in Pakistan", numberOfItems: entries.length,
          itemListElement: entries.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.name, url: `${SITE_URL}/brands/${e.slug}` })) },
      ]} />
      <header className="rise max-w-3xl">
        <div className={`${CAPS} text-gold`}>Brands A–Z</div>
        <h1 className="mt-5 font-display text-5xl font-light leading-[1.02] tracking-tight sm:text-6xl">
          Every brand, <em className="font-normal text-sale">A to Z</em>
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
          {entries.length} Pakistani clothing brands, {onSale} of them on sale right now. Tap a brand to see its sale, its best deals and its past sales.
        </p>
        {sales && <CheckedNote checkedAt={sales.checked_at} className="mt-4" />}
      </header>

      <nav aria-label="Jump to a letter" className="sticky top-16 z-10 -mx-5 flex flex-wrap gap-1 border-b border-line bg-canvas/95 px-5 py-3 backdrop-blur-md sm:-mx-8 sm:px-8">
        {[...groups.keys()].map((l) => (
          <a key={l} href={`#letter-${l}`} className="grid h-8 min-w-8 place-items-center rounded-full font-display text-lg text-ink-soft hover:bg-sand hover:text-ink">{l}</a>
        ))}
      </nav>

      <div className="space-y-12">
        {[...groups.entries()].map(([letter, list]) => (
          <section key={letter} id={`letter-${letter}`} aria-label={letter} className="grid scroll-mt-32 gap-4 border-t border-line pt-6 md:grid-cols-[5rem_minmax(0,1fr)]">
            <h2 className="font-display text-4xl font-light text-gold">{letter}</h2>
            <ul className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((e) => (
                <li key={e.slug}>
                  <Link href={`/brands/${e.slug}`} className="group flex items-baseline justify-between gap-4 border-b border-line/70 py-3">
                    <span className="font-display text-xl tracking-tight group-hover:text-sale">{e.name}</span>
                    <span className={`shrink-0 text-sm ${e.sale ? "text-sale" : "text-faint"}`}>{e.note}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <SuggestBrand />
    </div>
  );
}
