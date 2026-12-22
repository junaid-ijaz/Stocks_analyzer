import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { type Overview, adminGet, daysFrom } from "@/lib/admin";
import { DailyChart, Down, RangePicker, Tile, TopTable, topRows, Weekly } from "./ui";

export const metadata: Metadata = { title: "Overview" };

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-sand/60" />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

async function Dashboard({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const days = daysFrom((await searchParams).days, 30);
  const got = await adminGet<Overview>(`/api/admin/overview?days=${days}`, `/admin?days=${days}`);
  if ("down" in got) return <Down />;
  const o = got.data;
  const t = o.totals;
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-light tracking-tight">Visitors</h1>
        <RangePicker path="/admin" days={days} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Visitors" value={t.visitors} note={`${t.returning.toLocaleString("en-PK")} came back from before`} />
        <Tile label="Visits" value={t.sessions} note={`${pct(t.bounced, t.sessions)} saw one page only`} />
        <Tile label="Pages viewed" value={t.page_views} note={t.sessions ? `${(t.page_views / t.sessions).toFixed(1)} a visit` : undefined} />
        <Tile label="Signed up" value={o.counts.users} note={`${o.counts.alerts.toLocaleString("en-PK")} sale alerts set`} />
      </div>

      <DailyChart daily={o.daily} days={days} today={o.today} />

      <section className="space-y-3">
        <h2 className="font-display text-2xl tracking-tight">App and alerts</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Installs" value={o.app.installs} note={`${o.app.install_prompts.toLocaleString("en-PK")} saw the install offer`} />
          <Tile label="Used the app" value={o.app.app_visitors} note="visitors who opened it from the home screen" />
          <Tile label="Notifications on" value={o.app.push_people} note={`people now, on ${o.app.push_devices.toLocaleString("en-PK")} devices · ${o.app.push_on} turned on, ${o.app.push_denied} blocked in range`} />
          <Tile label="Price alerts" value={o.app.price_alerts} note={`now, from ${o.app.price_alert_people.toLocaleString("en-PK")} people · ${o.app.price_alerts_sent} sent in range`} />
        </div>
      </section>

      <Weekly weeks={o.weekly} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TopTable title="Top pages" rows={topRows(o.pages)} link={(p) => p} />
        <TopTable title="Came from" rows={topRows(o.referrers)} />
        <TopTable title="First page of a visit" rows={o.landing.map((r) => ({ name: r.name, n: r.sessions }))} unit="visits" link={(p) => p} />
        <TopTable title="Devices" rows={topRows(o.devices)} />
        <TopTable title="Campaigns (utm_source)" rows={topRows(o.sources)} />
        <section className="rounded-2xl border border-line bg-surface p-5 text-sm">
          <h2 className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted">To do</h2>
          <p className="mt-3"><Link href="/admin/suggestions" className="hover:text-sale"><span className="font-display text-2xl tabular-nums">{o.suggestions}</span> brand suggestions waiting</Link></p>
          <p className="mt-2 text-muted">{o.counts.emails_sent.toLocaleString("en-PK")} alert emails sent{o.counts.emails_waiting ? `, ${o.counts.emails_waiting} waiting to go` : ""}.</p>
        </section>
      </div>

      <p className="text-xs text-faint">
        Our own count, from visitors whose cookie choice allows analytics (as for Google Analytics), with bots and these admin pages left out.
        Kept for 90 days. Google Analytics has the fuller picture, such as countries.
      </p>
    </div>
  );
}
