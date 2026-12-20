import Link from "next/link";
import { SECTIONS, productHref, type BrandSale, type Deal, type SaleStatus } from "@/lib/api";
import { day, fmt, price } from "@/lib/format";
import Ago from "./Ago";

/** The brand's shop address without "https://www.": what people recognise. */
export const shopName = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "");

export const sectionLabel = (key: string) => SECTIONS.find((s) => s.key === key)?.label ?? key;

/** Small spaced capitals: labels, eyebrows and table heads. */
export const CAPS = "text-[0.68rem] font-semibold uppercase tracking-[0.16em]";

const STATUS: Record<SaleStatus, [string, string, string]> = {
  sale: ["On sale", "text-sale", "bg-sale"],
  few: ["A few markdowns", "text-gold", "bg-gold"],
  none: ["Full price", "text-faint", "bg-faint"],
};

export function StatusPill({ status }: { status: SaleStatus | null }) {
  const [label, text, dot] = status ? STATUS[status] : ["Checking", "text-faint", "bg-faint"];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 ${CAPS} ${text}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot} ${status === "sale" ? "motion-safe:animate-pulse" : ""}`} />
      {label}
    </span>
  );
}

/** "Started 6 days ago", or "On since at least 18 Dec 2026" when it was on before we started looking. */
export function Since({ brand: b }: { brand: BrandSale }) {
  if (!b.since) return null;
  return b.since.first_check ? <>On since at least {day(b.since.started_at)}</> : <>Started <Ago iso={b.since.started_at} /></>;
}

/** "Up to 70% off", set like a magazine headline. */
export function UpTo({ off, size = "lg" }: { off: number; size?: "lg" | "xl" }) {
  return (
    <div className="flex items-end gap-2 text-sale">
      <span className={`${CAPS} mb-2 text-muted`}>Up to</span>
      <span className={`font-display font-light leading-[0.85] tracking-tight ${size === "xl" ? "text-7xl sm:text-8xl" : "text-6xl"}`}>
        {off}<span className="align-top text-[0.5em]">%</span>
      </span>
      <span className={`${CAPS} mb-2 text-muted`}>off</span>
    </div>
  );
}

/** A brand on sale: how big, how much of the shop, since when. */
export function BrandCard({ brand: b, index = 0 }: { brand: BrandSale; index?: number }) {
  const s = b.sale!;
  return (
    <article className="rise group relative flex h-full flex-col rounded-2xl border border-line bg-surface p-6 transition-shadow hover:shadow-[0_24px_60px_-30px_rgba(28,25,23,0.35)] sm:p-7" style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}>
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-display text-2xl font-medium leading-tight tracking-tight">
          {/* The whole card opens the brand's page. */}
          <Link href={`/brands/${b.slug}`} className="after:absolute after:inset-0 after:rounded-2xl">{b.name}</Link>
        </h3>
        <StatusPill status={s.status} />
      </div>
      <WhereChips brand={b} className="relative mt-3" />

      <div className="mt-7"><UpTo off={s.max_off} /></div>

      <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-5 text-sm">
        <div>
          <dt className={`${CAPS} text-faint`}>Reduced</dt>
          <dd className="mt-1 tabular-nums text-ink-soft">{fmt(s.on_sale_items, 0)} pieces</dd>
        </div>
        <div>
          <dt className={`${CAPS} text-faint`}>Typically</dt>
          <dd className="mt-1 tabular-nums text-ink-soft">{s.typical_off}% off</dd>
        </div>
      </dl>

      {s.sections.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-1.5 text-xs">
          {s.sections.map((x) => (
            <li key={x.name} className="rounded-full border border-line px-2.5 py-1 text-muted">{sectionLabel(x.name)} · {x.max_off}%</li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 pt-6 text-sm">
        <span className="text-xs text-faint">{b.since ? <Since brand={b} /> : s.complete === false ? "Part of the shop read so far" : null}</span>
        <span aria-hidden className="text-ink transition-transform group-hover:translate-x-1">→</span>
      </div>
    </article>
  );
}

const GLOBE = (
  <svg aria-hidden viewBox="0 0 16 16" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4">
    <circle cx="8" cy="8" r="6.25" /><path d="M1.75 8h12.5M8 1.75c1.8 1.9 2.6 4 2.6 6.25S9.8 12.35 8 14.25C6.2 12.35 5.4 10.25 5.4 8S6.2 3.65 8 1.75Z" />
  </svg>
);
const PIN = (
  <svg aria-hidden viewBox="0 0 16 16" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4">
    <path d="M8 14.5s4.75-4.3 4.75-8.1a4.75 4.75 0 1 0-9.5 0C3.25 10.2 8 14.5 8 14.5Z" /><circle cx="8" cy="6.4" r="1.6" />
  </svg>
);

function WhereChip({ icon, tone = "plain", title, children }: { icon: React.ReactNode; tone?: "plain" | "gold"; title?: string; children: React.ReactNode }) {
  const look = tone === "gold" ? "border-gold/40 bg-gold/10 text-ink" : "border-line bg-canvas text-ink-soft";
  return (
    <li title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.72rem] font-medium leading-none ${look}`}>
      {icon}{children}
    </li>
  );
}

/** Where you can buy from a brand, as chips: online (every brand here has an online shop), and its own shops
 *  when it has them, or "Online only" when it says it has none. Shops we can't confirm get no chip. */
export function WhereChips({ brand: b, className = "" }: { brand: Pick<BrandSale, "shops" | "cities">; className?: string }) {
  const n = b.cities?.length ?? 0;
  return (
    <ul aria-label="Where to buy" className={`flex flex-wrap gap-1.5 ${className}`}>
      {b.shops === false ? (
        <WhereChip icon={GLOBE} tone="gold">Online only</WhereChip>
      ) : (
        <>
          {b.shops && (
            <WhereChip icon={PIN} tone="gold" title={n > 1 ? b.cities!.join(", ") : undefined}>
              {n === 1 ? `Shop in ${b.cities![0]}` : n ? `Shops in ${n} cities` : "Has shops"}
            </WhereChip>
          )}
          <WhereChip icon={GLOBE}>Online</WhereChip>
        </>
      )}
    </ul>
  );
}

/** Who a brand dresses, as one quiet line: "Women · Men · Kids". */
const dresses = (sections: string[]) => sections.map(sectionLabel).join(" · ");

/** The shared tile: the brand's name set large on a sand label, the details underneath. */
function Tile({ name, badge, children, foot, muted = false }: { name: React.ReactNode; badge?: React.ReactNode; children?: React.ReactNode; foot: React.ReactNode; muted?: boolean }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_50px_-28px_rgba(28,25,23,0.4)]">
      {badge && <div className="pointer-events-none absolute left-3.5 top-3 z-10">{badge}</div>}
      <div className={`grid min-h-32 flex-1 place-items-center px-4 pb-7 pt-9 text-center transition-colors duration-300 sm:min-h-36 ${muted ? "bg-canvas" : "bg-sand/70"} group-hover:bg-ink`}>
        <h3 className={`font-display text-[1.6rem] font-normal leading-[1.08] tracking-tight text-balance transition-colors duration-300 group-hover:text-canvas sm:text-3xl ${muted ? "text-ink-soft" : "text-ink"}`}>{name}</h3>
      </div>
      <div className="space-y-1.5 border-t border-line px-4 py-3.5">
        {children}
        <div className="flex items-center justify-between gap-2">{foot}</div>
      </div>
    </article>
  );
}

/** A brand not on sale (or with only a few markdowns): its name, who it dresses, and where it stands. */
export function BrandTile({ brand: b }: { brand: BrandSale }) {
  const s = b.sale;
  return (
    <Tile
      name={<Link href={`/brands/${b.slug}`} className="after:absolute after:inset-0 after:rounded-2xl">{b.name}</Link>}
      badge={<StatusPill status={s?.status ?? null} />}
      foot={<span className={`${CAPS} text-faint`}>{dresses(b.sections)}</span>}
    >
      <p className="text-sm leading-snug text-muted">
        {s?.status === "few" ? <>{fmt(s.on_sale_items, 0)} reduced · <span className="whitespace-nowrap text-gold">up to {s.max_off}%</span></> : s ? "All at full price" : "Not read yet"}
      </p>
      <WhereChips brand={b} className="pt-1" />
    </Tile>
  );
}

/** A brand we can only point to: its page says so, with a link to its shop and the sales on instead. */
export function ShopTile({ name, url, slug }: { name: string; url: string; slug: string }) {
  return (
    <Tile
      muted
      name={<Link href={`/brands/${slug}`} className="after:absolute after:inset-0 after:rounded-2xl">{name}</Link>}
      foot={<><span className="truncate text-sm text-muted">{shopName(url)}</span><span aria-hidden className="text-faint transition-colors group-hover:text-ink">→</span></>}
    />
  );
}

/** One reduced piece: picture, discount, prices, and a link to its page here (price history, is the discount real). */
export function DealCard({ deal: d, brandName }: { deal: Deal; brandName?: string }) {
  const name = brandName ?? d.brand_name;
  const off = Math.round(d.off * 100);
  const href = productHref(d);
  const cls = "group flex h-full gap-4 rounded-2xl border border-line bg-surface p-3 pr-4 transition-colors hover:border-ink/40";
  const inner = (
    <>
      {/* Our numbers lead; the brand's picture is a small thumbnail, loaded from its shop, never copied or stored. */}
      <div className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden rounded-lg bg-sand">
        {d.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5 py-0.5">
        <div className="min-w-0">
          {name && <div className={`${CAPS} truncate text-faint`}>{name}</div>}
          <div className="mt-1 line-clamp-2 text-sm leading-snug text-ink-soft group-hover:text-ink">{d.title}</div>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <span className="font-display text-xl leading-none text-sale">−{off}%</span>
          <span className="text-sm font-medium text-ink">{price(d.price)}</span>
          {d.was && <s className="text-xs text-faint">{price(d.was)}</s>}
        </div>
      </div>
    </>
  );
  return href
    ? <Link href={href} prefetch={false} className={cls}>{inner}</Link>
    : <a href={d.url} target="_blank" rel="noopener noreferrer nofollow" className={cls}>{inner}</a>;
}

export function DealGrid({ deals, brandName }: { deals: Deal[]; brandName?: string }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {deals.map((d) => (
        <li key={`${d.brand}-${d.handle ?? d.id}`} className="min-w-0">
          <DealCard deal={d} brandName={brandName} />
        </li>
      ))}
    </ul>
  );
}

export function CheckedNote({ checkedAt, className = "" }: { checkedAt: string | null; className?: string }) {
  return (
    <p className={`text-xs text-faint ${className}`}>
      {checkedAt ? <>Prices checked <Ago iso={checkedAt} /></> : "Prices are being checked"} · straight from each brand&apos;s own shop
    </p>
  );
}

/** A section's heading: a small eyebrow over a serif title, with room for a link or controls. */
export function SectionHead({ eyebrow, title, children, id }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode; id?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        {eyebrow && <div className={`${CAPS} mb-2 text-gold`}>{eyebrow}</div>}
        <h2 id={id} className="font-display text-3xl font-normal tracking-tight sm:text-4xl">{title}</h2>
      </div>
      {children}
    </div>
  );
}

/** Questions and answers: serif title on the left, the list on the right. */
export function Faq({ faq, title = "Good to know" }: { faq: [string, string][]; title?: string }) {
  return (
    <section aria-labelledby="faq" className="grid gap-8 border-t border-line pt-14 md:grid-cols-[1fr_2fr]">
      <div>
        <div className={`${CAPS} mb-2 text-gold`}>Questions</div>
        <h2 id="faq" className="font-display text-3xl font-normal tracking-tight">{title}</h2>
      </div>
      <div className="divide-y divide-line border-y border-line">
        {faq.map(([q, a]) => (
          <details key={q} className="group">
            <summary className="flex cursor-pointer items-center justify-between gap-6 py-5 text-[1.05rem] text-ink">
              {q}
              <span aria-hidden className="faq-plus font-display text-2xl font-light leading-none text-muted">+</span>
            </summary>
            <p className="max-w-2xl pb-6 text-sm leading-relaxed text-muted">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** "Women", "Men"…: rounded choices, the chosen one filled in ink. */
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm transition-colors ${on ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-ink-soft hover:border-ink/40"}`}>
      {children}
    </button>
  );
}
