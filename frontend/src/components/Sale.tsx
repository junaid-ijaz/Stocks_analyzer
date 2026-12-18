import Link from "next/link";
import { SECTIONS, type BrandSale, type Deal, type SaleStatus } from "@/lib/api";
import { day, fmt, price } from "@/lib/format";
import Ago from "./Ago";

/** The brand's shop address without "https://www.": what people recognise. */
export const shopName = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "");

export const sectionLabel = (key: string) => SECTIONS.find((s) => s.key === key)?.label ?? key;

const STATUS: Record<SaleStatus, [string, string]> = {
  sale: ["On sale", "bg-rose-600 text-white"],
  few: ["A few markdowns", "bg-amber-100 text-amber-900"],
  none: ["No sale right now", "bg-zinc-100 text-zinc-600"],
};

export function StatusPill({ status }: { status: SaleStatus | null }) {
  const [label, style] = status ? STATUS[status] : ["Checking…", "bg-zinc-100 text-zinc-500"];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${style}`}>{label}</span>;
}

/** "Started 6 days ago", or "On since at least 18 Dec 2026" when it was on before we started looking. */
export function Since({ brand: b }: { brand: BrandSale }) {
  if (!b.since) return null;
  return b.since.first_check ? <>On since at least {day(b.since.started_at)}</> : <>Started <Ago iso={b.since.started_at} /></>;
}

/** A brand at a glance: is it on sale, how big, since when. */
export function BrandCard({ brand: b }: { brand: BrandSale }) {
  const s = b.sale;
  const onSale = s?.status === "sale";
  return (
    <article className={`flex h-full flex-col rounded-xl border bg-white p-4 sm:p-5 ${onSale ? "border-rose-200" : "border-zinc-200"}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-semibold leading-tight">
          <Link href={`/brands/${b.slug}`} className="hover:text-emerald-700">{b.name}</Link>
        </h3>
        <StatusPill status={s?.status ?? null} />
      </div>

      {s && s.status !== "none" ? (
        <div className="mt-3">
          <div className={`text-3xl font-semibold tracking-tight tabular-nums ${onSale ? "text-rose-700" : "text-zinc-800"}`}>Up to {s.max_off}% off</div>
          <p className="mt-1 text-sm text-zinc-600">
            {fmt(s.on_sale_items, 0)} {s.on_sale_items === 1 ? "item" : "items"} reduced
            {onSale && <>, {Math.round(s.share * 100)}% of the shop. Typically {s.typical_off}% off.</>}
          </p>
          {s.complete === false && <p className="mt-1 text-xs text-zinc-500">From the first {fmt(s.items, 0)} items in the shop: we&apos;ll read the rest next time.</p>}
        </div>
      ) : (
        <p className="mt-3 text-sm text-zinc-600">{s ? "Everything is at full price today." : "We're reading this brand's shop for the first time."}</p>
      )}

      {onSale && s.sections.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {s.sections.map((x) => (
            <li key={x.name} className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-700">{sectionLabel(x.name)} <b className="font-semibold">up to {x.max_off}%</b></li>
          ))}
        </ul>
      )}

      <div className="mt-auto pt-4">
        {onSale && b.since && <p className="mb-2 text-xs text-zinc-500"><Since brand={b} /></p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <Link href={`/brands/${b.slug}`} className="font-medium text-emerald-700 hover:text-emerald-800">{s && s.status !== "none" ? "See the deals →" : "Sale history →"}</Link>
          <a href={b.url} target="_blank" rel="noopener noreferrer nofollow" className="text-zinc-500 hover:text-zinc-800">{shopName(b.url)} ↗</a>
        </div>
      </div>
    </article>
  );
}

/** One reduced product: picture, discount, prices, and a link to it in the brand's own shop. */
export function DealCard({ deal: d, brandName }: { deal: Deal; brandName?: string }) {
  const name = brandName ?? d.brand_name;
  return (
    <a href={d.url} target="_blank" rel="noopener noreferrer nofollow" className="group flex h-full flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white hover:border-emerald-400">
      <div className="relative aspect-[3/4] bg-zinc-100">
        {d.image && (
          // The brand's own picture, small, straight from its shop: we don't copy or store it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        )}
        <span className="absolute left-2 top-2 rounded-md bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white tabular-nums">−{Math.round(d.off * 100)}%</span>
      </div>
      <div className="flex flex-1 flex-col p-3">
        {name && <div className="text-xs font-medium text-zinc-500">{name}</div>}
        <div className="mt-0.5 line-clamp-2 text-sm leading-snug group-hover:text-emerald-800">{d.title}</div>
        <div className="mt-auto pt-2 text-sm tabular-nums">
          <b className="font-semibold text-rose-700">{price(d.price)}</b>
          {d.was && <s className="ml-1.5 text-xs text-zinc-400">{price(d.was)}</s>}
        </div>
      </div>
    </a>
  );
}

export function DealGrid({ deals, brandName }: { deals: Deal[]; brandName?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {deals.map((d) => (
        <li key={`${d.brand}-${d.id}`} className="min-w-0">
          <DealCard deal={d} brandName={brandName} />
        </li>
      ))}
    </ul>
  );
}

export function CheckedNote({ checkedAt }: { checkedAt: string | null }) {
  return (
    <p className="text-xs text-zinc-500">
      {checkedAt ? <>Prices checked <Ago iso={checkedAt} />.</> : "Prices are being checked."} We read each brand&apos;s own online shop every few hours.
      Prices can change at any time: check the brand&apos;s site before you buy.
    </p>
  );
}
