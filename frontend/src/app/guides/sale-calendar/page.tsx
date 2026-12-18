import Link from "next/link";
import Guide, { LiveBox, Part, guideMetadata } from "@/components/Guide";
import { salesNow } from "@/lib/seo";
import { season } from "@/lib/topics";

export const metadata = guideMetadata("sale-calendar");

/** The usual year, month by month. Eid moves about 11 days earlier each year, so it has its own note. */
const YEAR: [string, string, string][] = [
  ["January – February", "Winter end-of-season sales", "Brands clear winter stock: khaddar, karandi, marina and shawls. Often the deepest discounts of the year, and the sizes go fast."],
  ["March – April", "Lawn launches", "New summer lawn arrives at full price. Few real sales, though last year's lawn is sometimes cleared out cheaply."],
  ["May", "Quiet", "Mostly new summer collections at full price. Worth watching for small mid-season offers."],
  ["June – August", "Summer end-of-season sales", "Lawn and summer pret are cleared, usually starting in late June or July and running for weeks. Many brands add Independence Day (14 August) offers."],
  ["September – October", "New winter", "Autumn and winter collections launch at full price. A few brands run mid-season sales."],
  ["November", "White Friday", "Pakistan's name for Black Friday: usually around the last Friday of November, often stretched over a week or more."],
  ["December", "Winter sales begin", "Year-end and winter sales start, often around 25 December and the new year, and run into January."],
];

export default async function SaleCalendar() {
  const sales = await salesNow();
  const brands = sales?.brands ?? [];
  const on = brands.filter((b) => b.sale?.status === "sale").sort((a, b) => b.sale!.max_off - a.sale!.max_off);
  const now = season(sales?.checked_at);
  return (
    <Guide slug="sale-calendar">
      {sales && (
        <LiveBox title={now ? `It's ${now.replace(/ \d{4}$/, "").toLowerCase()} season` : "This week"}>
          <p>
            <strong className="text-ink">{on.length} of {brands.length}</strong> brands we follow have a sale on, at up to{" "}
            <strong className="text-sale">{on[0]?.sale?.max_off ?? 0}% off</strong>.
            {on.length > 0 && <> The deepest: {on.slice(0, 4).map((b, i) => <span key={b.slug}>{i ? ", " : ""}<Link href={`/brands/${b.slug}`}>{b.name}</Link></span>)}.</>}
          </p>
          <p className="mt-2"><Link href="/">See every sale on now →</Link></p>
        </LiveBox>
      )}

      <Part title="The short answer">
        <p>
          Pakistani clothing brands have two big sales a year, both at the <strong>end of a season</strong>: winter sales in
          December to February, and summer sales in June to August. In between come <strong>White Friday</strong> in November
          and shorter offers around <strong>Eid</strong> and <strong>14 August</strong>.
        </p>
        <p>
          The reason is stock. Brands launch a new season&apos;s collections at full price, then clear what&apos;s left before the
          next one arrives. That&apos;s why the end of a season is when discounts are deepest, and why the start of one is the
          worst time to wait for a sale.
        </p>
      </Part>

      <Part title="Month by month">
        <ol className="divide-y divide-line border-y border-line">
          {YEAR.map(([when, what, why]) => (
            <li key={when} className="grid gap-1 py-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
              <span className="font-display text-lg text-gold">{when}</span>
              <span><strong className="block text-ink">{what}</strong><span className="mt-1 block text-base">{why}</span></span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted">This is the usual pattern, not a promise: each brand picks its own dates, and some sell all year round.</p>
      </Part>

      <Part title="What about Eid?">
        <p>
          Eid follows the Islamic calendar, so it comes about 11 days earlier each year. Before Eid, most brands launch
          <strong> festive collections at full price</strong> rather than cutting prices: it&apos;s their busiest time. The
          offers tend to come <strong>after Eid</strong>, when festive stock is cleared, or as small discounts in the last
          days of Ramadan.
        </p>
      </Part>

      <Part title="How to make the most of it">
        <ul>
          <li><strong>Go early in a sale.</strong> The deepest discounts usually start on the first days, and popular sizes sell out. Later, prices may drop further on what&apos;s left.</li>
          <li><strong>Buy out of season.</strong> Winter sales are the time for next winter&apos;s basics; summer sales for next year&apos;s lawn, if you don&apos;t mind last season&apos;s prints.</li>
          <li><strong>Check the real discount, not the banner.</strong> See our guide to <Link href="/guides/real-sale">spotting a real sale</Link>.</li>
          <li><strong>Let us tell you.</strong> Sign in on any brand&apos;s page and we&apos;ll email you the day its sale starts.</li>
        </ul>
      </Part>
    </Guide>
  );
}
