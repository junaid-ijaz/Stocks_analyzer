import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import AlertButton from "@/components/AlertButton";
import BrandAlert from "@/components/BrandAlert";
import JsonLd, { breadcrumbLd, faqLd } from "@/components/JsonLd";
import { CAPS, CheckedNote, DealGrid, Faq, SectionHead, Since, StatusPill, UpTo, sectionLabel, shopName } from "@/components/Sale";
import type { BrandPage } from "@/lib/api";
import { day, fmt } from "@/lib/format";
import { brandPage, salesNow } from "@/lib/seo";

/** One page per brand: "Gul Ahmed sale" is what people search for. */

export async function generateStaticParams() {
  const sales = await salesNow();
  return sales?.brands.length ? sales.brands.map((b) => ({ slug: b.slug })) : [{ slug: "gul-ahmed" }];
}

function headline(b: BrandPage) {
  const s = b.sale;
  if (s?.status === "sale") return `${b.name} sale: up to ${s.max_off}% off right now`;
  if (s?.status === "few") return `${b.name}: a few markdowns, up to ${s.max_off}% off`;
  return `Is ${b.name} on sale? Not right now`;
}

/** The answer in a sentence: the description and the first question's answer. */
function answer(b: BrandPage) {
  const s = b.sale;
  if (!s) return `We've only just started following ${b.name}, and haven't read its shop yet. New brands are read within a few hours.`;
  if (s.status === "sale") return `Yes. ${b.name} has ${fmt(s.on_sale_items, 0)} items reduced, ${Math.round(s.share * 100)}% of its online shop, at up to ${s.max_off}% off. Most reductions are around ${s.typical_off}%.`;
  if (s.status === "few") return `Not a full sale: ${b.name} has marked down only ${fmt(s.on_sale_items, 0)} ${s.on_sale_items === 1 ? "item" : "items"}, at up to ${s.max_off}% off.`;
  return `No. Everything in ${b.name}'s online shop is at full price today.`;
}

export async function generateMetadata({ params }: PageProps<"/brands/[slug]">): Promise<Metadata> {
  const b = await brandPage((await params).slug);
  if (b === undefined) return { title: "Brand not found", robots: { index: false } };
  if (b === null) return {};
  return {
    title: headline(b),
    description: `${answer(b)} See the best deals and ${b.name}'s past sales. Checked every few hours.`,
    alternates: { canonical: `/brands/${b.slug}` },
  };
}

export default function BrandSalePage({ params }: PageProps<"/brands/[slug]">) {
  return (
    <Suspense fallback={<BrandSkeleton />}>
      <Brand params={params} />
    </Suspense>
  );
}

/** Shaped like the page that is coming. */
function BrandSkeleton() {
  const block = "rounded-2xl bg-sand motion-safe:animate-pulse";
  return (
    <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]" role="status" aria-label="Loading">
      <div className="space-y-6">
        <div className={`h-4 w-40 ${block}`} />
        <div className={`h-20 w-2/3 ${block}`} />
        <div className={`h-24 w-full max-w-xl ${block}`} />
      </div>
      <div className={`h-72 ${block}`} />
    </div>
  );
}

async function Brand({ params }: { params: PageProps<"/brands/[slug]">["params"] }) {
  const { slug } = await params;
  const b = await brandPage(slug);
  if (b === undefined) notFound();
  if (b === null) {
    return <p className="rounded-2xl border border-line bg-surface p-8 text-muted">We couldn&apos;t load this brand just now. Please try again in a minute.</p>;
  }
  const s = b.sale;
  const reduced = s && s.status !== "none";
  const past = b.history.filter((p) => p.ended_at);

  const faq: [string, string][] = [
    [`Is ${b.name} on sale right now?`, answer(b)],
    [
      `When does ${b.name} have sales?`,
      `Most Pakistani clothing brands hold their biggest sales at the end of each season: winter sales from December into January and summer sales from July into August, with more around 11.11, White Friday and before the Eids.${past.length ? ` We've seen ${b.name} hold ${past.length} ${past.length === 1 ? "sale" : "sales"} since we started following it: see the list on this page.` : ""}`,
    ],
    [`Where do these prices come from?`, `From ${b.name}'s own online shop (${shopName(b.url)}), read every few hours. Prices can change at any time, so check there before you buy. We're independent and not connected to ${b.name}.`],
  ];

  return (
    <div className="space-y-24">
      <JsonLd data={[faqLd(faq), breadcrumbLd([["Sales", "/"], [b.name, `/brands/${b.slug}`]])]} />

      <section className="rise grid items-end gap-12 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <nav aria-label="Breadcrumb" className={`${CAPS} text-faint`}>
            <Link href="/" className="hover:text-ink">All sales</Link> <span aria-hidden className="mx-1.5">/</span> <span className="text-gold">{b.name}</span>
          </nav>
          <h1 className="mt-6 font-display text-5xl font-light leading-none tracking-tight sm:text-7xl">{b.name}</h1>
          <div className="mt-5"><StatusPill status={s?.status ?? null} /></div>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">{answer(b)}</p>
          {s?.complete === false && <p className="mt-3 max-w-xl text-sm text-faint">From the first {fmt(s.items, 0)} pieces in {b.name}&apos;s shop: it asked us to slow down, so we&apos;ll read the rest next time.</p>}
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a href={b.url} target="_blank" rel="noopener noreferrer nofollow" className="group inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-colors hover:bg-sale">
              {reduced ? "Shop the sale" : "Visit the shop"} at {shopName(b.url)} <span aria-hidden className="transition-transform group-hover:translate-x-0.5">↗</span>
            </a>
            {/* Who's signed in is known only at request time: the rest of the page is built ahead. */}
            <Suspense fallback={<AlertButton slug={b.slug} name={b.name} signedIn={false} current={null} />}>
              <BrandAlert slug={b.slug} name={b.name} />
            </Suspense>
            <CheckedNote checkedAt={b.checked_at} />
          </div>
        </div>

        {reduced && (
          <div className="rounded-2xl border border-line bg-surface p-7">
            <UpTo off={s.max_off} size="xl" />
            <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-line pt-5 text-sm">
              <Fact label="Reduced" value={`${fmt(s.on_sale_items, 0)}`} />
              <Fact label="Of the shop" value={`${Math.round(s.share * 100)}%`} />
              <Fact label="Typically" value={`${s.typical_off}% off`} />
            </dl>
            {s.status === "sale" && b.since && <p className="mt-5 text-xs text-faint"><Since brand={b} /></p>}
          </div>
        )}
      </section>

      {reduced && (
        <section aria-labelledby="glance" className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHead id="glance" eyebrow="The spread" title="How deep the cuts go" />
            <Spread buckets={s.buckets} />
          </div>
          {s.sections.length > 0 && (
            <div>
              <SectionHead eyebrow="By department" title="What's reduced" />
              <dl className="divide-y divide-line border-y border-line">
                {s.sections.map((x) => (
                  <div key={x.name} className="flex items-baseline justify-between gap-4 py-4">
                    <dt className="font-display text-xl">{sectionLabel(x.name)}</dt>
                    <dd className="text-sm tabular-nums text-muted">{fmt(x.items, 0)} pieces · up to <span className="font-medium text-sale">{x.max_off}%</span></dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      )}

      {b.deals.length > 0 && (
        <section aria-labelledby="best">
          <SectionHead id="best" eyebrow="The deepest cuts" title={<>Best of the {b.name} sale</>}>
            <Link href="/deals" className="group text-sm font-medium text-ink">
              Deals from every brand <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </SectionHead>
          <DealGrid deals={b.deals.slice(0, 24)} brandName={b.name} />
        </section>
      )}

      <section aria-labelledby="history" className="grid gap-8 md:grid-cols-[1fr_2fr]">
        <div>
          <div className={`${CAPS} mb-2 text-gold`}>Sale diary</div>
          <h2 id="history" className="font-display text-3xl font-normal tracking-tight">{b.name}&apos;s past sales</h2>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">Every sale we&apos;ve seen, from the day it started. The diary grows through the year.</p>
        </div>
        {b.history.length ? (
          <ol className="divide-y divide-line border-y border-line">
            {b.history.map((p) => (
              <li key={p.started_at} className="flex flex-wrap items-baseline justify-between gap-3 py-4">
                <span className="text-ink-soft">{p.first_check ? "Before " : ""}{day(p.started_at)} — {p.ended_at ? day(p.ended_at) : <span className="font-medium text-sale">on now</span>}</span>
                <span className="font-display text-xl tabular-nums text-sale">up to {p.max_off}%</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="border-y border-line py-6 text-muted">No sales recorded yet. We note every one from the day it starts.</p>
        )}
      </section>

      <Faq faq={faq} />
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={`${CAPS} text-faint`}>{label}</dt>
      <dd className="mt-1 tabular-nums text-ink-soft">{value}</dd>
    </div>
  );
}

/** How the discounts spread out, as labelled bars: one crimson, deeper for bigger discounts. */
const SHADES = ["#efd5d9", "#dfa9b2", "#c97786", "#b44a5d", "#a3233a"];

function Spread({ buckets }: { buckets: { from: number; to: number; items: number }[] }) {
  const most = Math.max(1, ...buckets.map((x) => x.items));
  return (
    <dl className="space-y-4">
      {buckets.map((x, i) => {
        const label = x.to >= 100 ? `${x.from}% or more` : `${x.from}–${x.to}%`;
        return (
          <div key={x.from} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3.5rem] items-center gap-4" title={`${fmt(x.items, 0)} pieces ${label} off`}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="h-2 rounded-full bg-sand">
              <div className="h-2 rounded-full" style={{ width: `${(x.items / most) * 100}%`, background: SHADES[i] }} />
            </dd>
            <dd className="text-right text-sm tabular-nums text-ink-soft">{fmt(x.items, 0)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
