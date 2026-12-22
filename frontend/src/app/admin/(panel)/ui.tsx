import Link from "next/link";
import { CAPS } from "@/components/Sale";
import type { Count } from "@/lib/admin";

/** The API isn't answering. */
export function Down() {
  return (
    <section className="rounded-3xl border border-line bg-surface p-8 text-center sm:p-10">
      <h2 className="font-display text-2xl">We can&apos;t reach the API</h2>
      <p className="mx-auto mt-3 max-w-md text-muted">The API isn&apos;t answering just now. Check it&apos;s running, then reload.</p>
    </section>
  );
}

const RANGES = [{ days: 1, label: "24 hours" }, { days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 90, label: "90 days" }];

export function RangePicker({ path, days, extra = "" }: { path: string; days: number; extra?: string }) {
  return (
    <nav aria-label="Time range" className="flex flex-wrap gap-2">
      {RANGES.map((r) => (
        <Link key={r.days} href={`${path}?days=${r.days}${extra}`} aria-current={r.days === days ? "page" : undefined}
          className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${r.days === days ? "border-ink bg-ink text-canvas" : "border-line text-muted hover:border-ink hover:text-ink"}`}>
          {r.label}
        </Link>
      ))}
    </nav>
  );
}

export function Tile({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className={`${CAPS} text-muted`}>{label}</div>
      <div className="mt-2 font-display text-4xl tabular-nums tracking-tight">{typeof value === "number" ? value.toLocaleString("en-PK") : value}</div>
      {note && <div className="mt-1 text-sm text-muted">{note}</div>}
    </div>
  );
}

const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Visitors each day: one bar a day, its numbers on hover. The same figures are in the tables below. */
export function DailyChart({ daily, days, today }: { daily: { day: string; visitors: number; page_views: number }[]; days: number; today: string }) {
  // Every day in the range, with the empty ones as zero, so gaps show as gaps.
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const all = Array.from({ length: Math.max(days, 1) }, (_, i) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
    return byDay.get(day) ?? { day, visitors: 0, page_views: 0 };
  });
  const top = Math.max(1, ...all.map((d) => d.visitors));
  return (
    <figure className="rounded-2xl border border-line bg-surface p-5">
      <figcaption className="flex items-baseline justify-between">
        <span className={`${CAPS} text-muted`}>Visitors a day</span>
        <span className="text-sm tabular-nums text-faint">most: {top.toLocaleString("en-PK")}</span>
      </figcaption>
      <div className="mt-4 flex h-40 items-end gap-[2px] border-b border-line" role="list">
        {all.map((d) => (
          <div key={d.day} role="listitem" title={`${dayLabel(d.day)}: ${d.visitors} visitors, ${d.page_views} pages`}
            aria-label={`${dayLabel(d.day)}: ${d.visitors} visitors, ${d.page_views} pages`}
            className="group flex h-full min-w-0 flex-1 items-end">
            <div className="w-full rounded-t-[4px] bg-ink-soft transition-colors group-hover:bg-sale"
              style={{ height: d.visitors ? `${Math.max(2, (d.visitors / top) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-faint">
        <span>{dayLabel(all[0].day)}</span>
        <span>{dayLabel(all[all.length - 1].day)}</span>
      </div>
    </figure>
  );
}

/** A ranked list with a thin bar under each name, scaled to the first. */
export function TopTable({ title, rows, unit = "visitors", link }: { title: string; rows: { name: string | null; n: number }[]; unit?: string; link?: (name: string) => string | null }) {
  const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className={`${CAPS} flex justify-between text-muted`}><span>{title}</span><span>{unit}</span></h2>
      {rows.length ? (
        <ol className="mt-3 space-y-2.5">
          {rows.map((r) => {
            const href = r.name && link ? link(r.name) : null;
            return (
              <li key={r.name ?? "none"} className="text-sm">
                <div className="flex justify-between gap-4">
                  {href ? <Link href={href} className="truncate hover:text-sale">{r.name}</Link> : <span className="truncate">{r.name ?? "Unknown"}</span>}
                  <span className="tabular-nums text-muted">{r.n.toLocaleString("en-PK")}</span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-sand"><div className="h-1 rounded-full bg-gold" style={{ width: `${(r.n / top) * 100}%` }} /></div>
              </li>
            );
          })}
        </ol>
      ) : <p className="mt-3 text-sm text-faint">Nothing yet.</p>}
    </section>
  );
}

export function topRows(rows: Count[]) {
  return rows.map((r) => ({ name: r.name, n: r.visitors }));
}

const weekLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The trial's numbers week by week: did installs and notifications bring people back? */
export function Weekly({ weeks }: { weeks: { week: string; visitors: number; returning: number; app_visitors: number; installs: number; push_on: number; price_alerts: number }[] }) {
  const cols: [string, (w: (typeof weeks)[number]) => string | number][] = [
    ["Visitors", (w) => w.visitors],
    ["Came back", (w) => (w.visitors ? `${w.returning} · ${Math.round((w.returning / w.visitors) * 100)}%` : "–")],
    ["Used the app", (w) => w.app_visitors],
    ["Installs", (w) => w.installs],
    ["Notifications on", (w) => w.push_on],
    ["Price alerts set", (w) => w.price_alerts],
  ];
  return (
    <section className="overflow-x-auto rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted">Week by week (last 8 weeks)</h2>
      <table className="mt-3 w-full min-w-[36rem] text-left text-sm tabular-nums">
        <thead className="text-xs text-faint"><tr><th className="py-2 font-medium">Week of</th>{cols.map(([c]) => <th key={c} className="py-2 font-medium">{c}</th>)}</tr></thead>
        <tbody className="divide-y divide-line border-t border-line">
          {weeks.map((w) => (
            <tr key={w.week}><td className="py-2.5 text-ink-soft">{weekLabel(w.week)}</td>{cols.map(([c, f]) => <td key={c} className="py-2.5">{f(w)}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-faint">&ldquo;Came back&rdquo;: visitors that week who had also visited in an earlier week. Counts only visitors whose cookie choice allows analytics.</p>
    </section>
  );
}
