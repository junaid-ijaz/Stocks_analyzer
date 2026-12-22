import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import JsonLd, { breadcrumbLd, faqLd } from "@/components/JsonLd";
import PriceAlertButton from "@/components/PriceAlertButton";
import PriceChart from "@/components/PriceChart";
import ProductAlert from "@/components/ProductAlert";
import ShareButton from "@/components/ShareButton";
import { CAPS, DealGrid, Faq, SectionHead, sectionLabel, shopName } from "@/components/Sale";
import Ago from "@/components/Ago";
import { productHref, type Deal, type Product, type ProductPage } from "@/lib/api";
import { day, price } from "@/lib/format";
import { SITE_URL, bestDeals, productPage } from "@/lib/seo";

/**
 * One page per product: its price now, every price we've seen it at, and whether its discount is
 * real. "<product> price" is a search people make, and our history is what no shop shows them.
 */

export async function generateStaticParams() {
  // One real product checks the page builds; the rest are built when first asked for, then cached.
  const deal = (await bestDeals(1, 1))?.[0];
  const href = deal && productHref(deal);
  const [, , brand, handle] = href?.split("/") ?? [];
  return [brand && handle ? { brand, handle: decodeURIComponent(handle) } : { brand: "_", handle: "_" }];
}

const pct = (x: number) => Math.round(x * 100);

/** The page title: the product, its price, and what it's for. */
function headline(p: Product) {
  const off = pct(p.off);
  return `${p.title} by ${p.brand_name}: ${price(p.price)}${off ? ` (${off}% off)` : ""}, price history`;
}

/** The discount check in a sentence: the description, the box and the first answer. */
function verdict(p: ProductPage): { tone: "bad" | "good" | "unsure" | "none"; title: string; text: string } {
  const c = p.check;
  const off = pct(p.off);
  if (!c) {
    return { tone: "none", title: "Full price right now", text: `${p.title} isn't reduced at the moment. If ${p.brand_name} marks it down, we'll check the discount against what it sold for before.` };
  }
  if (c.status === "inflated" && c.regular != null && c.real_off != null) {
    const real = pct(c.real_off);
    return {
      tone: "bad",
      title: "The \u201Cwas\u201D price looks raised",
      text: `${p.brand_name} says this was ${price(p.was!)}, but for most of the month before the markdown we saw it selling at ${price(c.regular)}. `
        + (real > 0 ? `Against that, it's ${real}% off, not ${off}%.` : `So it's no cheaper now than it usually was.`),
    };
  }
  if (c.status === "honest" && c.regular != null) {
    return { tone: "good", title: "A real discount", text: `In the month before the markdown we saw it selling at ${price(c.regular)}, which matches the shop's \u201Cwas\u201D price. ${off}% off is the real saving.` };
  }
  const already = p.history.length > 0 && c.since === p.history[0].at;
  return {
    tone: "unsure",
    title: "Too soon to tell",
    text: already
      ? `It was already reduced when we started following it on ${day(c.since)}, so we haven't seen what it sold for before. We check every discount against the month before it.`
      : `We didn't see it at full price for long enough before it was reduced on ${day(c.since)} to check the \u201Cwas\u201D price.`,
  };
}

/** Where its price stands against everything we've seen. */
function standing(p: ProductPage) {
  const s = p.stats;
  if (!s) return "";
  if (!s.changes) return `It has been ${price(p.price)} every time we've checked since ${day(s.since)}.`;
  if (s.lowest_now) return `${price(p.price)} is the lowest price we've seen it at since we started following it on ${day(s.since)}.`;
  return `Since ${day(s.since)} we've seen it between ${price(s.low)} and ${price(s.high)}. The lowest was on ${day(s.low_at)}.`;
}

/** The message that goes with a shared link: the price, and what we found about the discount. */
function shareText(p: ProductPage) {
  const off = pct(p.off);
  const head = `${p.title} by ${p.brand_name}: ${price(p.price)}${off ? ` (${off}% off)` : ""}`;
  if (p.check?.status === "inflated") return `${head}, but the "was" price looks raised. See its price history`;
  if (p.check?.status === "honest") return `${head}, a real discount. See its price history`;
  if (p.stats?.lowest_now) return `${head}, the lowest price we've seen`;
  return head;
}

export async function generateMetadata({ params }: PageProps<"/p/[brand]/[handle]">): Promise<Metadata> {
  const { brand, handle } = await params;
  const p = await productPage(brand, handle);
  if (p === undefined) return { title: "Product not found", robots: { index: false } };
  if (p === null) return {};
  const path = `/p/${p.brand}/${p.handle}`;
  return {
    title: headline(p),
    description: `${p.title} from ${p.brand_name}: ${price(p.price)} today${p.was && p.off ? `, down from ${price(p.was)}` : ""}. ${verdict(p).text} ${standing(p)}`.slice(0, 300),
    alternates: { canonical: path },
    openGraph: { title: headline(p), url: path, ...(p.image ? { images: [bigger(p.image)] } : {}) },
    // Gone from the shop: still useful to someone who follows a link, but nothing to find in a search.
    ...(p.gone ? { robots: { index: false, follow: true } } : {}),
  };
}

/** The brand's own picture, a little larger: its image server resizes on request. */
const bigger = (src: string) => src.replace(/width=\d+/, "width=720");

export default function ProductPricePage({ params }: PageProps<"/p/[brand]/[handle]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <ProductView params={params} />
    </Suspense>
  );
}

function Skeleton() {
  const block = "rounded-2xl bg-sand motion-safe:animate-pulse";
  return (
    <div className="grid gap-12 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" role="status" aria-label="Loading">
      <div className={`aspect-[3/4] ${block}`} />
      <div className="space-y-6">
        <div className={`h-4 w-40 ${block}`} />
        <div className={`h-16 w-3/4 ${block}`} />
        <div className={`h-24 w-full ${block}`} />
      </div>
    </div>
  );
}

const TONES = {
  bad: "border-sale/40 bg-sale-tint text-sale-deep",
  good: "border-line bg-surface text-ink",
  unsure: "border-line bg-surface text-ink",
  none: "border-line bg-surface text-ink",
} as const;

async function ProductView({ params }: { params: PageProps<"/p/[brand]/[handle]">["params"] }) {
  const { brand, handle } = await params;
  const p = await productPage(brand, handle);
  if (p === undefined) notFound();
  if (p === null) {
    return <p className="rounded-2xl border border-line bg-surface p-8 text-muted">We couldn&apos;t load this product just now. Please try again in a minute.</p>;
  }
  const off = pct(p.off);
  const v = verdict(p);
  const path = `/p/${p.brand}/${p.handle}`;
  const kind = [sectionLabel(p.section), p.product_type].filter(Boolean).join(" · ");

  const faq: [string, string][] = [
    [`How much is ${p.title} from ${p.brand_name}?`, `${price(p.price)} in ${p.brand_name}'s online shop when we last checked${p.was && off ? `, reduced from ${price(p.was)} (${off}% off)` : ""}. ${standing(p)}`],
    [`Is the discount real?`, v.text],
    [`How do you check a discount?`, `Shops show their own \u201Cwas\u201D price. We read ${p.brand_name}'s prices every few hours and keep every change, so when something is reduced we compare the \u201Cwas\u201D price with what it actually sold for in the month before. If the \u201Cwas\u201D price is more than 5% higher, we say so.`],
    [`Where do these prices come from?`, `From ${p.brand_name}'s own online shop (${shopName(p.url.split("/products/")[0])}). Prices can change at any time, so check there before you buy. We're independent and not connected to ${p.brand_name}.`],
  ];

  return (
    <div className="space-y-20">
      <JsonLd data={[
        faqLd(faq),
        breadcrumbLd([["Sales", "/"], ["Brands", "/brands"], [p.brand_name, `/brands/${p.brand}`], [p.title, path]]),
        {
          "@type": "Product", name: p.title, url: `${SITE_URL}${path}`,
          brand: { "@type": "Brand", name: p.brand_name },
          ...(p.image ? { image: bigger(p.image) } : {}),
          ...(p.product_type ? { category: p.product_type } : {}),
          offers: {
            "@type": "Offer", url: p.url, price: p.price, priceCurrency: "PKR",
            availability: p.gone || !p.available ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
            seller: { "@type": "Organization", name: p.brand_name },
          },
        },
      ]} />

      <section className="rise grid items-start gap-10 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-sand">
          {p.image && (
            // The brand's own picture, loaded from its shop, never copied or stored.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bigger(p.image)} alt={p.title} className="h-full w-full object-cover" />
          )}
          {off > 0 && !p.gone && <span className="absolute left-4 top-4 rounded-full bg-sale px-3 py-1 font-display text-lg text-canvas tabular-nums">−{off}%</span>}
        </div>

        <div>
          <nav aria-label="Breadcrumb" className={`${CAPS} text-faint`}>
            <Link href="/" className="hover:text-ink">All sales</Link> <span aria-hidden className="mx-1.5">/</span>
            <Link href={`/brands/${p.brand}`} className="hover:text-ink">{p.brand_name} sale</Link>
          </nav>
          <h1 className="mt-5 font-display text-4xl font-light leading-tight tracking-tight sm:text-5xl">{p.title}</h1>
          <p className="mt-3 text-sm text-muted">
            <Link href={`/brands/${p.brand}`} className="underline decoration-gold underline-offset-4">{p.brand_name}</Link>{kind && <> · {kind}</>}
          </p>

          <div className="mt-7 flex flex-wrap items-baseline gap-x-4 gap-y-2 tabular-nums">
            <span className={`font-display text-5xl leading-none ${off ? "text-sale" : "text-ink"}`}>{price(p.price)}</span>
            {p.was && off > 0 && <s className="text-xl text-faint">{price(p.was)}</s>}
            {p.stats?.lowest_now && <span className={`${CAPS} rounded-full bg-ink px-3 py-1 text-canvas`}>Lowest price we&apos;ve seen</span>}
          </div>

          {p.gone ? (
            <p className="mt-6 rounded-xl border border-line bg-surface p-4 text-sm text-muted">No longer in {p.brand_name}&apos;s online shop. We last saw it on {day(p.last_seen)}.</p>
          ) : !p.available ? (
            <p className="mt-6 text-sm text-muted">Sold out online when we last checked.</p>
          ) : null}

          <div className={`mt-7 rounded-2xl border p-5 ${TONES[v.tone]}`}>
            <div className={`${CAPS} ${v.tone === "bad" ? "text-sale" : "text-gold"}`}>Is the discount real?</div>
            <p className="mt-2 font-display text-2xl leading-tight">{v.title}</p>
            <p className="mt-2 text-sm leading-relaxed opacity-90">{v.text}</p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            {!p.gone && (
              <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="group inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-colors hover:bg-sale">
                Buy at {shopName(p.url.split("/products/")[0])} <span aria-hidden className="transition-transform group-hover:translate-x-0.5">↗</span>
              </a>
            )}
            {!p.gone && (
              // Who's signed in is known only at request time: the rest of the page is built ahead.
              <Suspense fallback={<PriceAlertButton brand={p.brand} handle={p.handle} title={p.title} price={p.price} signedIn={false} current={null} />}>
                <ProductAlert brand={p.brand} handle={p.handle} title={p.title} price={p.price} />
              </Suspense>
            )}
            <ShareButton path={path} title={<>this <em className="text-sale">{p.brand_name}</em> piece</>} text={shareText(p)} type="product" />
            <p className="text-xs text-faint">Price checked <Ago iso={p.last_seen} /> · straight from {p.brand_name}&apos;s own shop</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="history" className="grid gap-8 md:grid-cols-[1fr_2fr]">
        <div>
          <div className={`${CAPS} mb-2 text-gold`}>Price history</div>
          <h2 id="history" className="font-display text-3xl font-normal tracking-tight">Every price we&apos;ve seen</h2>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">{standing(p)} We check every few hours and keep each change.</p>
        </div>
        <div className="space-y-8">
          <PriceChart history={p.history} until={p.last_seen} regular={p.check?.status === "inflated" ? p.check.regular : null} />
          {p.history.length > 0 && (
            <table className="w-full text-left text-sm tabular-nums">
              <caption className="sr-only">Each change in price</caption>
              <thead className={`${CAPS} text-faint`}><tr><th className="py-2 font-semibold">From</th><th className="font-semibold">Price</th><th className="font-semibold">Shop&apos;s &ldquo;was&rdquo;</th></tr></thead>
              <tbody className="divide-y divide-line border-y border-line">
                {[...p.history].reverse().map((h) => {
                  const cut = h.was && h.price < h.was ? pct(1 - h.price / h.was) : 0;
                  return (
                    <tr key={h.at}>
                      <td className="py-3 text-ink-soft">{day(h.at)}</td>
                      <td className={cut >= 5 ? "text-sale" : "text-ink"}>{price(h.price)}{cut >= 5 && <span className="ml-2 text-xs">−{cut}%</span>}</td>
                      <td className="text-faint">{h.was && cut ? price(h.was) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {p.stats && p.stats.changes === 0 && (
            <p className="text-sm text-muted">We started following this piece on {day(p.stats.since)}. The chart fills in as its price changes.</p>
          )}
        </div>
      </section>

      {p.more.length > 0 && (
        <section aria-labelledby="more">
          <SectionHead id="more" eyebrow={`More from ${p.brand_name}`} title="Also reduced">
            <Link href={`/brands/${p.brand}`} className="group text-sm font-medium text-ink">
              The whole {p.brand_name} sale <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </SectionHead>
          <DealGrid deals={p.more.map(asDeal)} brandName={p.brand_name} />
        </section>
      )}

      <Faq faq={faq} />

      <p className="text-sm text-muted">
        Want to know how to read a sale? See <Link href="/guides/real-sale" className="underline decoration-gold underline-offset-4">how to spot a real sale</Link>.
      </p>
    </div>
  );
}

const asDeal = (p: Product): Deal => ({ id: 0, handle: p.handle, title: p.title, url: p.url, image: p.image, section: p.section, price: p.price, was: p.was, off: p.off, available: p.available, brand: p.brand, brand_name: p.brand_name });
