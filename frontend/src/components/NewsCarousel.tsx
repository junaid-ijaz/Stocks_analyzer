"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Effect, MarketNewsItem } from "@/lib/api";
import { ARROW, EffectBadge, newsWhen } from "./NewsItem";

const EDGE: Record<Effect, string> = { positive: "border-t-emerald-500", negative: "border-t-rose-500", mixed: "border-t-amber-500", neutral: "border-t-zinc-300" };

export default function NewsCarousel({ items, total }: { items: MarketNewsItem[]; total: number }) {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  function measure() {
    const el = track.current;
    if (el) setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  }

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  function move(way: 1 | -1) {
    const el = track.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const card = (el.firstElementChild as HTMLElement).offsetWidth + 12;
    el.scrollBy({ left: way * Math.max(1, Math.floor(el.clientWidth / card)) * card, behavior: smooth ? "smooth" : "auto" });
  }

  return (
    <section aria-labelledby="news-heading" className="rounded-xl border border-emerald-200 bg-emerald-50/70 py-4">
      <div className="mb-3 flex items-center justify-between gap-3 px-4">
        <h2 id="news-heading" className="text-lg font-semibold tracking-tight">Market news</h2>
        <div className="flex items-center gap-2">
          <Arrow label="Previous news" disabled={edge.start} onClick={() => move(-1)} path="M15 6l-6 6 6 6" />
          <Arrow label="More news" disabled={edge.end} onClick={() => move(1)} path="M9 6l6 6-6 6" />
          <Link href="/news" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">See all news</Link>
        </div>
      </div>
      <ul ref={track} onScroll={measure} tabIndex={0} aria-label="Latest market news" className="relative flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:thin]">
        {items.map((n) => <li key={n.url} className="w-[80%] shrink-0 snap-start sm:w-80"><Card item={n} /></li>)}
        <li className="w-44 shrink-0 snap-start">
          <Link href="/news" className="grid h-full place-items-center rounded-lg border border-emerald-200 bg-white p-4 text-center text-sm font-medium text-emerald-700 hover:border-emerald-400">
            <span>See all news →<span className="mt-1 block font-normal text-zinc-600">{total} stories this week</span></span>
          </Link>
        </li>
      </ul>
    </section>
  );
}

function Card({ item: n }: { item: MarketNewsItem }) {
  return (
    <a href={n.url} target="_blank" rel="noreferrer" className={`group flex h-full flex-col rounded-lg border border-t-4 border-zinc-200 bg-white p-4 hover:shadow-md ${EDGE[n.effect]}`}>
      <span><EffectBadge item={n} /></span>
      <h3 className="mt-2 line-clamp-3 font-medium leading-snug group-hover:underline">{n.title}</h3>
      <p className="mb-3 mt-1 line-clamp-2 text-sm text-zinc-600">{n.why}</p>
      <div className="mt-auto space-y-1 text-xs">
        <Sectors item={n} effect="positive" label="Helps" color="text-emerald-700" />
        <Sectors item={n} effect="negative" label="Hurts" color="text-rose-700" />
        <p className="truncate pt-1 text-zinc-500">{n.source} · {newsWhen(n)}</p>
      </div>
    </a>
  );
}

function Sectors({ item, effect, label, color }: { item: MarketNewsItem; effect: Effect; label: string; color: string }) {
  const names = item.sectors.filter((s) => s.effect === effect && !s.company_only).map((s) => s.name);
  if (!names.length) return null;
  return <p className="truncate" title={names.join(", ")}><span className={`font-medium ${color}`}><span aria-hidden className="text-[9px]">{ARROW[effect]}</span> {label}</span> {names.join(", ")}</p>;
}

function Arrow({ label, path, ...props }: { label: string; path: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} {...props} className="hidden h-9 w-9 cursor-pointer place-items-center rounded-full border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white sm:grid">
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
    </button>
  );
}
