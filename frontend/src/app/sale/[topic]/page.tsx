import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd, { breadcrumbLd, faqLd } from "@/components/JsonLd";
import { BrandCard, CAPS, CheckedNote, DealGrid, Faq, SectionHead } from "@/components/Sale";
import { SITE_URL, bestDeals, salesNow } from "@/lib/seo";
import { TOPICS, TOPIC_BY_KEY, topicBrands, topicDeals, topicOff } from "@/lib/topics";

/** "Women's sale", "50% off sale", "designer sale": one page for each way people search for sales. */

export function generateStaticParams() {
  return TOPICS.map((t) => ({ topic: t.key }));
}

export async function generateMetadata({ params }: PageProps<"/sale/[topic]">): Promise<Metadata> {
  const t = TOPIC_BY_KEY.get((await params).topic);
  if (!t) return { title: "Not found", robots: { index: false } };
  const sales = await salesNow();
  const { onSale } = topicBrands(t, sales?.brands ?? []);
  const top = onSale.slice(0, 4).map((b) => `${b.name} (${topicOff(t, b)}% off)`).join(", ");
  return {
    title: t.title,
    description: onSale.length ? `${onSale.length} brands on sale now: ${top}${onSale.length > 4 ? " and more" : ""}. ${t.intro}` : t.intro,
    alternates: { canonical: `/sale/${t.key}` },
  };
}

export default async function TopicPage({ params }: PageProps<"/sale/[topic]">) {
  const t = TOPIC_BY_KEY.get((await params).topic);
  if (!t) notFound();
  const [sales, deals] = await Promise.all([salesNow(), bestDeals(60, 800)]);
  const brands = sales?.brands ?? [];
  const { about, onSale } = topicBrands(t, brands);
  const kindOf = new Map(brands.map((b) => [b.slug, b.kind]));
  const best = topicDeals(t, deals ?? [], kindOf).slice(0, 24);
  const faq = t.faq(onSale.length, about.length);

  return (
    <div className="space-y-20">
      <JsonLd data={[
        breadcrumbLd([["Sales", "/"], [t.label, `/sale/${t.key}`]]),
        faqLd(faq),
        ...(onSale.length ? [{
          "@type": "ItemList", name: t.title,
          itemListElement: onSale.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: `${b.name} sale`, url: `${SITE_URL}/brands/${b.slug}` })),
        }] : []),
      ]} />

      <header className="rise max-w-3xl">
        <nav aria-label="Breadcrumb" className={`${CAPS} flex gap-2 text-faint`}>
          <Link href="/" className="hover:text-ink">All sales</Link><span aria-hidden>/</span><span className="text-gold">{t.label}</span>
        </nav>
        <h1 className="mt-6 font-display text-5xl font-light leading-[1.02] tracking-tight text-balance sm:text-6xl">
          {t.heading[0]} <em className="font-normal text-sale">{t.heading[1]}</em>
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">{t.intro}</p>
        {sales && <CheckedNote checkedAt={sales.checked_at} className="mt-4" />}
      </header>

      <section aria-labelledby="brands-on-sale">
        <SectionHead id="brands-on-sale" eyebrow="On sale now" title={onSale.length ? `${onSale.length} ${onSale.length === 1 ? "brand" : "brands"} with a sale on` : "No sales right now"} />
        {onSale.length ? (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {onSale.map((b, i) => <li key={b.slug} className="min-w-0"><BrandCard brand={b} index={i} /></li>)}
          </ul>
        ) : (
          <p className="rounded-2xl border border-line bg-surface p-8 text-muted">None of these brands has a sale on right now. We check every few hours, so look again soon.</p>
        )}
      </section>

      {best.length > 0 && (
        <section aria-labelledby="best-pieces">
          <SectionHead id="best-pieces" eyebrow="The deepest cuts" title="The best pieces right now">
            <Link href="/deals" className="text-sm font-medium underline decoration-gold underline-offset-4">Every deal →</Link>
          </SectionHead>
          <DealGrid deals={best} />
        </section>
      )}

      <Faq faq={faq} />

      <nav aria-label="More sales" className="border-t border-line pt-10">
        <div className={`${CAPS} mb-4 text-faint`}>More sales</div>
        <ul className="flex flex-wrap gap-2">
          {TOPICS.filter((x) => x.key !== t.key).map((x) => (
            <li key={x.key}><Link href={`/sale/${x.key}`} className="inline-block rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink-soft hover:border-ink/40 hover:text-ink">{x.label}</Link></li>
          ))}
          <li><Link href="/brands" className="inline-block rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink-soft hover:border-ink/40 hover:text-ink">All brands A–Z</Link></li>
        </ul>
      </nav>
    </div>
  );
}
