import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import AlertButton from "@/components/AlertButton";
import BrandAlert from "@/components/BrandAlert";
import ShareButton from "@/components/ShareButton";
import JsonLd, { breadcrumbLd, faqLd } from "@/components/JsonLd";
import { CAPS, CheckedNote, DealGrid, Faq, SectionHead, Since, StatusPill, UpTo, sectionLabel, shopName, WhereChips } from "@/components/Sale";
import type { BrandPage, BrandSale, OtherShop } from "@/lib/api";
import { day, fmt } from "@/lib/format";
import { SITE_URL, brandPage, salesNow } from "@/lib/seo";

/** One page per brand: "Gul Ahmed sale" is what people search for. */

export async function generateStaticParams() {
  const sales = await salesNow();
  const slugs = [...(sales?.brands ?? []), ...(sales?.elsewhere ?? [])].map((b) => ({ slug: b.slug }));
  return slugs.length ? slugs : [{ slug: "gul-ahmed" }];
}

/** "December 2026": people search "Gul Ahmed sale 2026", and a dated title shows the page is current. */
function month(iso: string | null) {
  return iso ? new Date(iso).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "Asia/Karachi" }) : "";
}

/** The page title: "<brand> sale", what people type, then the answer. */
function headline(b: BrandPage) {
  const s = b.sale;
  const when = month(b.checked_at);
  if (s?.status === "sale") return `${b.name} sale ${when}: up to ${s.max_off}% off right now`;
  if (s?.status === "few") return `${b.name} sale ${when}: a few pieces up to ${s.max_off}% off`;
  if (s) return `${b.name} sale ${when}: is it on? Not right now`;
  return `${b.name} sale: is it on right now?`;
}

/** A link-only brand from the list, by its page address. */
async function otherShop(slug: string): Promise<OtherShop | undefined> {
  return (await salesNow())?.elsewhere?.find((e) => e.slug === slug);
}

/** Sales like this brand's: others on sale that dress the same people, the same kind first. */
function similar(b: { slug: string; sections?: string[]; kind?: string }, brands: BrandSale[], n = 6): BrandSale[] {
  const sections = b.sections ?? ["women"];
  return brands
    .filter((x) => x.slug !== b.slug && x.sale?.status === "sale" && x.sections.some((y) => sections.includes(y)))
    .sort((x, y) => Number(y.kind === b.kind) - Number(x.kind === b.kind) || (y.sale!.max_off - x.sale!.max_off))
    .slice(0, n);
}

/** The answer in a sentence: the description and the first question's answer. */
function answer(b: BrandPage) {
  const s = b.sale;
  if (!s) return `We've only just started following ${b.name}, and haven't read its shop yet. New brands are read within a few hours.`;
  if (s.status === "sale") return `Yes. ${b.name} has ${fmt(s.on_sale_items, 0)} items reduced, ${Math.round(s.share * 100)}% of its online shop, at up to ${s.max_off}% off. Most reductions are around ${s.typical_off}%.`;
  if (s.status === "few") return `Not a full sale: ${b.name} has marked down only ${fmt(s.on_sale_items, 0)} ${s.on_sale_items === 1 ? "item" : "items"}, at up to ${s.max_off}% off.`;
  return `No. Everything in ${b.name}'s online shop is at full price today.`;
}

/** The message that goes with a shared link: the news first. */
function shareText(b: BrandPage) {
  const s = b.sale;
  if (s?.status === "sale") return `${b.name} sale is on: up to ${s.max_off}% off, ${fmt(s.on_sale_items, 0)} pieces reduced`;
  if (s?.status === "few") return `${b.name} has a few pieces reduced, up to ${s.max_off}% off`;
  return `Is ${b.name} on sale? Its sales, checked every few hours`;
}

export async function generateMetadata({ params }: PageProps<"/brands/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const b = await brandPage(slug);
  if (b === undefined) {
    const o = await otherShop(slug);
    if (!o) return { title: "Brand not found", robots: { index: false } };
    return {
      title: `${o.name} sale: is it on right now?`,
      description: `Looking for the ${o.name} sale? ${o.name}'s shop doesn't share its prices with us, so check ${shopName(o.url)}, and see the Pakistani brands with a sale on right now.`,
      alternates: { canonical: `/brands/${o.slug}` },
      // Little of our own to say yet, so search engines skip it; its links still count.
      robots: { index: false, follow: true },
    };
  }
  if (b === null) return {};
  return {
    title: headline(b),
    description: `${answer(b)} See the best deals and ${b.name}'s past sales. Checked every few hours.`,
    alternates: { canonical: `/brands/${b.slug}` },
    openGraph: { title: headline(b), url: `/brands/${b.slug}` },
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
  const [b, sales] = await Promise.all([brandPage(slug), salesNow()]);
  if (b === undefined) {
    const o = sales?.elsewhere?.find((e) => e.slug === slug);
    if (!o) notFound();
    return <OtherShopPage shop={o} brands={sales?.brands ?? []} />;
  }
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
      <JsonLd data={[
        faqLd(faq),
        breadcrumbLd([["Sales", "/"], ["Brands", "/brands"], [b.name, `/brands/${b.slug}`]]),
        {
          "@type": "WebPage", name: headline(b), url: `${SITE_URL}/brands/${b.slug}`,
          ...(b.checked_at ? { dateModified: b.checked_at } : {}),
          about: { "@type": "Brand", name: b.name, url: b.url },
        },
      ]} />

      <section className="rise grid items-end gap-12 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <nav aria-label="Breadcrumb" className={`${CAPS} text-faint`}>
            <Link href="/" className="hover:text-ink">All sales</Link> <span aria-hidden className="mx-1.5">/</span>
            <Link href="/brands" className="hover:text-ink">Brands</Link> <span aria-hidden className="mx-1.5">/</span> <span className="text-gold">{b.name}</span>
          </nav>
          <h1 className="mt-6 font-display text-5xl font-light leading-none tracking-tight sm:text-7xl">
            {b.name} <em className="font-normal text-sale">sale</em>
          </h1>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <StatusPill status={s?.status ?? null} />
            <WhereChips brand={b} />
          </div>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">{answer(b)}</p>
          {s?.complete === false && <p className="mt-3 max-w-xl text-sm text-faint">From the first {fmt(s.items, 0)} pieces in {b.name}&apos;s shop: it asked us to slow down, so we&apos;ll read the rest next time.</p>}
          {b.shops != null && (
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-faint">
              {b.shops === false ? <>{b.name} sells online only: it has no shops of its own, its site says.</>
                : b.cities?.length ? <>Shops in {b.cities.length === 1 ? b.cities[0] : `${b.cities.slice(0, -1).join(", ")} and ${b.cities.at(-1)}`} as well as online, from its own store list.
                  In-store prices can differ from online ones.</>
                : <>Sells in its own shops as well as online. In-store prices can differ from online ones.</>}
            </p>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a href={b.url} target="_blank" rel="noopener noreferrer nofollow" className="group inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-colors hover:bg-sale">
              {reduced ? "Shop the sale" : "Visit the shop"} at {shopName(b.url)} <span aria-hidden className="transition-transform group-hover:translate-x-0.5">↗</span>
            </a>
            {/* Who's signed in is known only at request time: the rest of the page is built ahead. */}
            <Suspense fallback={<AlertButton slug={b.slug} name={b.name} signedIn={false} current={null} />}>
              <BrandAlert slug={b.slug} name={b.name} />
            </Suspense>
            <ShareButton path={`/brands/${b.slug}`} title={<>the <em className="text-sale">{b.name}</em> sale</>} text={shareText(b)} type="brand" />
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

      <Shops brand={b} />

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

      <Similar brands={similar(b, sales?.brands ?? [])} name={b.name} />

      <Faq faq={faq} />
    </div>
  );
}

/** A Google Maps search for a brand's shops: real addresses, directions and opening hours, always current. */
const mapSearch = (name: string, city?: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} clothing store${city ? ` ${city}` : " near me"}`)}`;

/** Where to find the brand's own shops: a map search for each city, and its own list with every address. */
function Shops({ brand: b }: { brand: BrandPage }) {
  if (!b.shops) return null;
  const cities = b.cities ?? [];
  const external = { target: "_blank", rel: "noopener noreferrer nofollow" } as const;
  return (
    <section aria-labelledby="shops" className="grid gap-8 md:grid-cols-[1fr_2fr]">
      <div>
        <div className={`${CAPS} mb-2 text-gold`}>Shop in person</div>
        <h2 id="shops" className="font-display text-3xl font-normal tracking-tight">Find a {b.name} shop</h2>
        <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
          {cities.length
            ? <>{b.name} has shops in {cities.length === 1 ? cities[0] : `${cities.length} cities`}. Pick yours to see each shop on a map, with directions and opening hours.</>
            : <>{b.name} has shops of its own. Find the nearest on a map, with directions and opening hours.</>}
          {" "}Sale prices in shops can differ from online ones.
        </p>
        {b.store_page && (
          <a href={b.store_page} {...external} className="group mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink underline decoration-gold underline-offset-4">
            Every address on {shopName(b.url)} <span aria-hidden className="transition-transform group-hover:translate-x-0.5">↗</span>
          </a>
        )}
      </div>
      {cities.length ? (
        <ul className="grid grid-cols-2 gap-2.5 self-start sm:grid-cols-3 lg:grid-cols-4">
          {cities.map((city) => (
            <li key={city}>
              <a href={mapSearch(b.name, city)} {...external} aria-label={`${b.name} shops in ${city}, on Google Maps`}
                className="group flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm transition-colors hover:border-ink hover:bg-ink hover:text-canvas">
                <span className="flex min-w-0 items-center gap-2">
                  <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-gold" fill="none" stroke="currentColor" strokeWidth="1.4">
                    <path d="M8 14.5s4.75-4.3 4.75-8.1a4.75 4.75 0 1 0-9.5 0C3.25 10.2 8 14.5 8 14.5Z" /><circle cx="8" cy="6.4" r="1.6" />
                  </svg>
                  <span className="truncate">{city}</span>
                </span>
                <span aria-hidden className="text-faint transition-colors group-hover:text-canvas">↗</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <div className="self-start">
          <a href={mapSearch(b.name)} {...external} className="group inline-flex items-center gap-2 rounded-full border border-ink px-6 py-3 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-canvas">
            Find the nearest shop on Google Maps <span aria-hidden className="transition-transform group-hover:translate-x-0.5">↗</span>
          </a>
        </div>
      )}
    </section>
  );
}

/** Links to sales like this one: for people, and so every brand page is a step from another. */
function Similar({ brands, name }: { brands: BrandSale[]; name: string }) {
  if (!brands.length) return null;
  return (
    <section aria-labelledby="similar">
      <SectionHead id="similar" eyebrow="More sales like this" title={<>If you like {name}</>}>
        <Link href="/brands" className="text-sm font-medium underline decoration-gold underline-offset-4">All brands A–Z →</Link>
      </SectionHead>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {brands.map((x) => (
          <li key={x.slug}>
            <Link href={`/brands/${x.slug}`} className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-ink/40">
              <span className="font-display text-xl leading-tight tracking-tight group-hover:text-sale">{x.name} sale</span>
              <span className="text-sm text-sale">Up to {x.sale!.max_off}% off</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A brand whose shop doesn't share its prices with us: we say so plainly, link to the shop, and show
 * the sales we can see, so someone searching "<brand> sale" still finds what they came for.
 */
function OtherShopPage({ shop, brands }: { shop: OtherShop; brands: BrandSale[] }) {
  const near = similar({ slug: shop.slug, sections: ["women", "men", "kids"] }, brands, 12);
  const faq: [string, string][] = [
    [`Is ${shop.name} on sale right now?`, `We can't tell automatically: ${shop.name}'s online shop doesn't share its prices in a form we can read. Check ${shopName(shop.url)} for its current sale.`],
    [`Which brands are on sale instead?`, near.length ? `${near.slice(0, 6).map((x) => `${x.name} (up to ${x.sale!.max_off}% off)`).join(", ")}, and more on this page.` : "None of the brands we follow has a sale on right now."],
  ];
  return (
    <div className="space-y-20">
      <JsonLd data={[faqLd(faq), breadcrumbLd([["Sales", "/"], ["Brands", "/brands"], [shop.name, `/brands/${shop.slug}`]])]} />
      <section className="rise max-w-3xl">
        <nav aria-label="Breadcrumb" className={`${CAPS} text-faint`}>
          <Link href="/" className="hover:text-ink">All sales</Link> <span aria-hidden className="mx-1.5">/</span>
          <Link href="/brands" className="hover:text-ink">Brands</Link> <span aria-hidden className="mx-1.5">/</span> <span className="text-gold">{shop.name}</span>
        </nav>
        <h1 className="mt-6 font-display text-5xl font-light leading-none tracking-tight sm:text-7xl">{shop.name} <em className="font-normal text-sale">sale</em></h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
          {shop.name}&apos;s online shop doesn&apos;t share its prices in a way we can read, so we can&apos;t tell you whether it has a sale on. Its own shop will.
        </p>
        <a href={shop.url} target="_blank" rel="noopener noreferrer nofollow" className="group mt-8 inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-colors hover:bg-sale">
          Visit {shopName(shop.url)} <span aria-hidden className="transition-transform group-hover:translate-x-0.5">↗</span>
        </a>
      </section>
      {near.length > 0 && (
        <section aria-labelledby="on-sale-instead">
          <SectionHead id="on-sale-instead" eyebrow="On sale right now" title="Brands with a sale on today">
            <Link href="/" className="text-sm font-medium underline decoration-gold underline-offset-4">Every sale →</Link>
          </SectionHead>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {near.map((x) => (
              <li key={x.slug}>
                <Link href={`/brands/${x.slug}`} className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-ink/40">
                  <span className="font-display text-xl leading-tight tracking-tight group-hover:text-sale">{x.name} sale</span>
                  <span className="text-sm text-sale">Up to {x.sale!.max_off}% off · {fmt(x.sale!.on_sale_items, 0)} pieces</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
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
