"use client";

import { useState } from "react";
import type { Effect, MarketNews } from "@/lib/api";
import { MARKET_DATA } from "@/lib/features";
import NewsItem, { ARROW, newsDay } from "./NewsItem";

const FILTERS: { key: Effect | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "positive", label: "Good" },
  { key: "negative", label: "Bad" },
  { key: "neutral", label: "No clear effect" },
];
const PAGE = 30;

export default function NewsFeed({ news }: { news: MarketNews }) {
  const [effect, setEffect] = useState<Effect | "all">("all");
  const [sector, setSector] = useState("");
  const [shown, setShown] = useState(PAGE);

  const inSector = news.items.filter((n) => !sector || n.sectors.some((s) => s.name === sector));
  // With a sector chosen, what counts is what the news means for that sector.
  const effectOf = (n: MarketNews["items"][number]) => (sector && n.sectors.find((s) => s.name === sector)?.effect) || n.effect;
  const matches = (key: Effect | "all") => inSector.filter((n) => key === "all" || effectOf(n) === key || (key === "neutral" && effectOf(n) === "mixed"));
  const list = matches(effect);
  const visible = list.slice(0, shown);

  const market = news.items.filter((n) => n.scope === "market");
  const good = market.filter((n) => n.effect === "positive").length;
  const bad = market.filter((n) => n.effect === "negative").length;

  const tally = new Map<string, { good: number; bad: number }>();
  for (const n of news.items) for (const s of n.sectors) {
    if (s.company_only) continue;
    const t = tally.get(s.name) ?? { good: 0, bad: 0 };
    if (s.effect === "positive") t.good++;
    if (s.effect === "negative") t.bad++;
    tally.set(s.name, t);
  }
  const sectors = [...tally].sort(([, a], [, b]) => b.good + b.bad - a.good - a.bad);
  const others = [...new Set(news.items.flatMap((n) => n.sectors.map((s) => s.name)))].sort();

  function choose(name: string) {
    setSector(name === sector ? "" : name);
    setEffect("all");
    setShown(PAGE);
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <aside className="space-y-4 lg:sticky lg:top-20 lg:order-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="font-semibold">News for the whole market</h2>
          <p className="text-sm text-zinc-600">Last {news.days} days</p>
          <div className="mt-3 flex gap-6">
            <div><span className="text-2xl font-semibold tabular-nums">{good}</span> <span className="text-sm text-emerald-700"><span aria-hidden className="text-[10px]">{ARROW.positive}</span> good</span></div>
            <div><span className="text-2xl font-semibold tabular-nums">{bad}</span> <span className="text-sm text-rose-700"><span aria-hidden className="text-[10px]">{ARROW.negative}</span> bad</span></div>
          </div>
        </section>
        {sectors.length > 0 && (
          <section className="hidden rounded-xl border border-zinc-200 bg-white p-5 lg:block">
            <h2 className="font-semibold">Sectors in the news</h2>
            <p className="mb-2 text-sm text-zinc-600">Good and bad stories. Pick one to see them.</p>
            <ul className="-mx-2">
              {sectors.slice(0, 12).map(([name, t]) => (
                <li key={name}>
                  <button type="button" aria-pressed={sector === name} onClick={() => choose(name)} className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm ${sector === name ? "bg-emerald-50 font-medium" : "hover:bg-zinc-50"}`}>
                    <span className="truncate">{name}</span>
                    <span className="flex shrink-0 gap-3 text-xs tabular-nums">
                      <span className={`w-8 text-right ${t.good ? "text-emerald-700" : "text-zinc-400"}`} aria-label={`${t.good} good`}>{ARROW.positive} {t.good}</span>
                      <span className={`w-8 text-right ${t.bad ? "text-rose-700" : "text-zinc-400"}`} aria-label={`${t.bad} bad`}>{ARROW.negative} {t.bad}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>

      <div className="min-w-0 lg:order-1">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Filter by effect" className="flex rounded-lg border border-zinc-200 bg-white p-1">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={effect === f.key} onClick={() => { setEffect(f.key); setShown(PAGE); }} className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium ${effect === f.key ? "bg-emerald-600 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}>
                {f.label} <span className="tabular-nums opacity-70">{matches(f.key).length}</span>
              </button>
            ))}
          </div>
          <select aria-label="Sector" value={sector} onChange={(e) => { setSector(e.target.value); setEffect("all"); setShown(PAGE); }} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm">
            <option value="">All sectors</option>
            {others.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        {sector && (
          <p className="mb-3 text-sm text-zinc-600">
            Showing news for <b className="font-semibold text-zinc-900">{sector}</b>. <button type="button" onClick={() => choose(sector)} className="cursor-pointer font-medium text-emerald-700 hover:underline">Show all sectors</button>
          </p>
        )}
        <div className="rounded-xl border border-zinc-200 bg-white">
          {visible.map((n, i) => {
            const day = newsDay(n.published);
            const newDay = i === 0 || newsDay(visible[i - 1].published) !== day;
            return (
              <div key={n.kind + n.url}>
                {newDay && <h2 className={`bg-zinc-50 px-5 py-2 text-sm font-semibold text-zinc-700 ${i === 0 ? "rounded-t-xl" : "border-t border-zinc-200"}`}>{day}</h2>}
                <div className={`px-5 py-4 ${newDay ? "" : "border-t border-zinc-100"}`}><NewsItem item={n} onSector={choose} /></div>
              </div>
            );
          })}
          {list.length === 0 && <p className="px-5 py-10 text-center text-sm text-zinc-600">{news.items.length ? "No news here right now." : "News is loading. Please check again in a minute."}</p>}
        </div>
        {list.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-3 w-full cursor-pointer rounded-lg border border-zinc-200 bg-white py-2.5 text-sm font-medium hover:bg-zinc-50">Show more</button>}
        <p className="mt-4 text-xs leading-relaxed text-zinc-500">
          Good or bad is worked out automatically from the headline, so it can be wrong. Read the full story before you act on it.
          {MARKET_DATA
            ? <>News doesn&apos;t change our fair values or buying prices. Sources: {news.sources.join(", ")} and PSX announcements.</>
            : <>Sources: {news.sources.join(", ")}.</>}
        </p>
      </div>
    </div>
  );
}
