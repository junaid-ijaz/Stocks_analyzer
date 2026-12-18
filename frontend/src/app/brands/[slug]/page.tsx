import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd, { breadcrumbLd, faqLd } from "@/components/JsonLd";
import { CheckedNote, DealGrid, Since, StatusPill, sectionLabel, shopName } from "@/components/Sale";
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
  if (!s) return `We're checking ${b.name}'s shop for the first time. Look again in a few minutes.`;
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

export default async function BrandSalePage({ params }: PageProps<"/brands/[slug]">) {
  const { slug } = await params;
  const b = await brandPage(slug);
  if (b === undefined) notFound();
  if (b === null) {
    return <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">We couldn&apos;t load this brand just now. Please try again in a minute.</p>;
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
    <div className="space-y-8">
      <JsonLd data={[faqLd(faq), breadcrumbLd([["Sales", "/"], [b.name, `/brands/${b.slug}`]])]} />
      <nav aria-label="Breadcrumb" className="text-sm text-zinc-500"><Link href="/" className="hover:text-emerald-700">All sales</Link> / {b.name}</nav>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{b.name} sale</h1>
          <StatusPill status={s?.status ?? null} />
        </div>
        <p className="max-w-2xl text-zinc-700">{answer(b)}</p>
        {s?.complete === false && <p className="text-sm text-zinc-500">These figures come from the first {fmt(s.items, 0)} items in {b.name}&apos;s shop: it asked us to slow down, so we&apos;ll read the rest next time.</p>}
        {s?.status === "sale" && b.since && <p className="text-sm text-zinc-600"><Since brand={b} />.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <a href={b.url} target="_blank" rel="noopener noreferrer nofollow" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">Shop at {shopName(b.url)} ↗</a>
        </div>
        <CheckedNote checkedAt={b.checked_at} />
      </section>

      {reduced && (
        <section aria-labelledby="glance" className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 id="glance" className="font-semibold">How big are the discounts?</h2>
            <p className="mb-4 text-sm text-zinc-600">Items reduced, by size of discount.</p>
            <Spread buckets={s.buckets} />
          </div>
          {s.sections.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <h2 className="font-semibold">What&apos;s reduced</h2>
              <p className="mb-4 text-sm text-zinc-600">Items reduced in each part of the shop.</p>
              <dl className="divide-y divide-zinc-100 text-sm">
                {s.sections.map((x) => (
                  <div key={x.name} className="flex justify-between gap-3 py-2">
                    <dt>{sectionLabel(x.name)}</dt>
                    <dd className="tabular-nums text-zinc-700">{fmt(x.items, 0)} items, up to <b className="font-semibold text-rose-700">{x.max_off}%</b> off</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      )}

      {b.deals.length > 0 && (
        <section aria-labelledby="best" className="space-y-3">
          <h2 id="best" className="text-lg font-semibold">Biggest discounts at {b.name}</h2>
          <DealGrid deals={b.deals} brandName={b.name} />
        </section>
      )}

      <section aria-labelledby="history" className="rounded-xl border border-zinc-200 bg-white p-5">
        <h2 id="history" className="font-semibold">{b.name}&apos;s sales we&apos;ve seen</h2>
        {b.history.length ? (
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {b.history.map((p) => (
              <li key={p.started_at} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{p.first_check ? "Before " : ""}{day(p.started_at)} to {p.ended_at ? day(p.ended_at) : <b className="font-semibold text-rose-700">now</b>}</span>
                <span className="tabular-nums text-zinc-600">up to {p.max_off}% off</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-600">None yet. We record every sale from the day it starts, so this list builds up over the year.</p>
        )}
      </section>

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

/** How the discounts spread out, as labelled bars: one hue, darker for bigger discounts. */
function Spread({ buckets }: { buckets: { from: number; to: number; items: number }[] }) {
  const most = Math.max(1, ...buckets.map((x) => x.items));
  const shades = ["bg-rose-200", "bg-rose-300", "bg-rose-400", "bg-rose-500", "bg-rose-600"];
  return (
    <dl className="space-y-2 text-sm">
      {buckets.map((x, i) => {
        const label = x.to >= 100 ? `${x.from}% or more` : `${x.from}–${x.to}%`;
        return (
          <div key={x.from} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.5rem] items-center gap-3" title={`${fmt(x.items, 0)} items ${label} off`}>
            <dt className="text-zinc-600">{label}</dt>
            <dd className="h-3 rounded-sm bg-zinc-100">
              <div className={`h-3 rounded-sm ${shades[i]}`} style={{ width: `${(x.items / most) * 100}%` }} />
            </dd>
            <dd className="text-right tabular-nums text-zinc-700">{fmt(x.items, 0)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
