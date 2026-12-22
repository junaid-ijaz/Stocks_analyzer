import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { type Journey, adminGet, daysFrom } from "@/lib/admin";
import { CAPS } from "@/components/Sale";
import { Down, RangePicker } from "../ui";

export const metadata: Metadata = { title: "Visitor journeys" };

export default function VisitorsPage({ searchParams }: PageProps<"/admin/visitors">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-sand/60" />}>
      <Journeys searchParams={searchParams} />
    </Suspense>
  );
}

const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Karachi" });

function length(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

async function Journeys({ searchParams }: Pick<PageProps<"/admin/visitors">, "searchParams">) {
  const params = await searchParams;
  const days = daysFrom(params.days, 7);
  const visitor = typeof params.visitor === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(params.visitor) ? params.visitor : null;
  const query = visitor ? `visitor=${visitor}&limit=200` : `days=${days}&limit=100`;
  const got = await adminGet<{ journeys: Journey[] }>(`/api/admin/journeys?${query}`, `/admin/visitors?${visitor ? `visitor=${visitor}` : `days=${days}`}`);
  if ("down" in got) return <Down />;
  const journeys = got.data.journeys;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-light tracking-tight">{visitor ? "One visitor" : "Visitor journeys"}</h1>
          <p className="mt-2 text-sm text-muted">
            {visitor ? <>Every visit from this browser. <Link href="/admin/visitors" className="underline underline-offset-2 hover:text-ink">Back to all</Link></>
              : "The latest visits, newest first: the pages each person opened, in order. Times are Pakistan time."}
          </p>
        </div>
        {!visitor && <RangePicker path="/admin/visitors" days={days} />}
      </div>

      {journeys.length ? (
        <ol className="space-y-3">
          {journeys.map((j) => (
            <li key={j.session} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                <span className="font-medium">{time(j.started)}</span>
                <span className="text-muted">{j.steps.length} {j.steps.length === 1 ? "page" : "pages"} · {length(j.seconds)}</span>
                <span className="text-muted">{j.device ?? "unknown device"}</span>
                <span className="text-muted">from {j.source ? `${j.source} (campaign)` : j.referrer ?? "direct or unknown"}</span>
                {j.returning && <span className={`${CAPS} text-gold`}>Returning</span>}
                {j.app && <span className={`${CAPS} text-sale`}>Installed app</span>}
                {!visitor && <Link href={`/admin/visitors?visitor=${j.visitor}`} className="ml-auto text-xs text-faint underline underline-offset-2 hover:text-ink">All their visits</Link>}
              </div>
              <ol className="mt-4 space-y-1.5 border-l border-line pl-4">
                {j.steps.map((s, i) => (
                  <li key={i} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 text-sm">
                    <span className="tabular-nums text-faint">{clock(s.at)}</span>
                    <span className="min-w-0 truncate">
                      <Link href={s.path} className="hover:text-sale">{s.path}</Link>
                      {s.title && <span className="text-faint"> · {s.title.replace(/ · Fairlight Value$/, "")}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-8 text-muted">No visits in this range yet.</p>
      )}
    </div>
  );
}
