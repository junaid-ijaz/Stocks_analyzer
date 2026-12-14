"use client";

import { useEffect, useMemo, useState } from "react";
import type { Broker, BrokerList, RankingKey } from "@/lib/api";

/**
 * Find a broker: filter PSX's whole list by city, online account opening and name, with PSX's own
 * monthly rankings as the guide to what's popular. Suspended and closing brokers are hidden unless asked for.
 */

const PAGE = 15;

// How much each PSX ranking counts towards "popular with investors": the ones about ordinary investors count most.
const WEIGHT: Record<RankingKey, number> = { active: 3, new: 3, investors: 3, value: 1, volume: 1 };

const RANK_LABEL: Record<RankingKey, string> = {
  active: "most active accounts",
  new: "most new accounts",
  investors: "most investors",
  value: "most money traded",
  volume: "most shares traded",
};

function popularity(b: Broker) {
  return (Object.entries(b.ranks) as [RankingKey, number][]).reduce((sum, [key, rank]) => sum + WEIGHT[key] * (11 - rank), 0);
}

type Sort = "popular" | "name";

export default function BrokerFinder({ initial }: { initial: BrokerList | null }) {
  const [data, setData] = useState<BrokerList | null>(initial);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [online, setOnline] = useState(false);
  const [ranked, setRanked] = useState(false);
  const [withInactive, setWithInactive] = useState(false);
  const [sort, setSort] = useState<Sort>("popular");
  const [shown, setShown] = useState(PAGE);
  const [tab, setTab] = useState<RankingKey>("active");

  // Built on the server normally; if the server couldn't reach our API then, try again here.
  useEffect(() => {
    if (initial) return;
    let live = true;
    fetch("/api/brokers")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((d: BrokerList) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [initial]);

  const all = useMemo(() => data?.brokers ?? [], [data]);
  const cities = useMemo(() => {
    const count = new Map<string, number>();
    for (const b of all) if (b.active && b.city) count.set(b.city, (count.get(b.city) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]);
  }, [all]);
  const inactive = all.filter((b) => !b.active).length;

  const q = query.trim().toLowerCase();
  const list = all
    .filter((b) => (withInactive || b.active)
      && (!city || b.city === city)
      && (!online || b.online)
      && (!ranked || Object.keys(b.ranks).length > 0)
      && (!q || b.name.toLowerCase().includes(q) || b.code === q.padStart(3, "0")))
    .sort((a, b) => (Number(b.active) - Number(a.active))
      || (sort === "popular" ? popularity(b) - popularity(a) : 0)
      || a.name.localeCompare(b.name));

  if (!data) {
    return failed
      ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">PSX&apos;s broker list couldn&apos;t be loaded right now. Please try again later.</p>
      : <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />;
  }

  const ranking = data.rankings.find((r) => r.key === tab) ?? data.rankings[0];
  const byCode = new Map(all.map((b) => [b.code, b]));
  const reset = () => setShown(PAGE);

  return (
    <div className="space-y-6">
      {data.rankings.length > 0 && (
        <section aria-labelledby="top10" className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="top10" className="font-semibold">PSX&apos;s top 10 brokers</h2>
            {data.period && <span className="text-xs text-zinc-500">{data.period.replace(/^For the period from /i, "")}, published by PSX</span>}
          </div>
          <div className="-mx-1 mt-3 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="PSX rankings">
            {data.rankings.map((r) => (
              <button key={r.key} type="button" role="tab" aria-selected={r.key === ranking.key} onClick={() => setTab(r.key)}
                className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-sm ${r.key === ranking.key ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-200 text-zinc-700 hover:border-zinc-300"}`}>
                {r.title}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-zinc-600">{ranking.hint}.</p>
          <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-6 sm:grid-cols-2" role="tabpanel">
            {ranking.entries.map((e) => {
              const b = e.code ? byCode.get(e.code) : undefined;
              return (
                <li key={e.rank} className="flex min-w-0 items-center gap-3 border-b border-zinc-100 py-2 text-sm">
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums ${e.rank <= 3 ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-600"}`}>{e.rank}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {b ? <a href={`#broker-${b.code}`} onClick={() => { setQuery(""); setCity(""); setOnline(false); setRanked(false); setWithInactive(true); setShown(all.length); }} className="hover:text-emerald-700 hover:underline">{e.name}</a> : e.name}
                  </span>
                  {b?.online && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">Online</span>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section aria-labelledby="find" className="space-y-4">
        <div>
          <h2 id="find" className="font-semibold">Find a broker</h2>
          <p className="text-sm text-zinc-600">All {all.length - inactive} active brokers on PSX. Popular ones first, using PSX&apos;s rankings above.</p>
        </div>

        <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); reset(); }} placeholder="Search by name or PSX number"
              aria-label="Search brokers" className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20" />
            <select value={city} onChange={(e) => { setCity(e.target.value); reset(); }} aria-label="City"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500">
              <option value="">All cities</option>
              {cities.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip on={online} onClick={() => { setOnline(!online); reset(); }}>Opens accounts online</Chip>
            <Chip on={ranked} onClick={() => { setRanked(!ranked); reset(); }}>In PSX&apos;s top 10</Chip>
            <span className="ml-auto flex items-center gap-2 text-sm text-zinc-600">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm">
                <option value="popular">Popular with investors</option>
                <option value="name">Name, A to Z</option>
              </select>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-600">
          <span aria-live="polite">{list.length === 0 ? "No brokers match." : `${list.length} broker${list.length === 1 ? "" : "s"}`}</span>
          {inactive > 0 && (
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={withInactive} onChange={(e) => { setWithInactive(e.target.checked); reset(); }} className="accent-emerald-600" />
              Also show {inactive} suspended or closing
            </label>
          )}
        </div>

        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
          {list.slice(0, shown).map((b) => <BrokerCard key={b.code} b={b} />)}
        </ul>
        {list.length > shown && (
          <button type="button" onClick={() => setShown(shown + PAGE * 2)}
            className="w-full cursor-pointer rounded-lg border border-zinc-300 bg-white py-2.5 text-sm font-medium text-zinc-700 hover:border-emerald-500 hover:text-emerald-700">
            Show more ({list.length - shown} left)
          </button>
        )}
      </section>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${on ? "border-emerald-600 bg-emerald-50 font-medium text-emerald-800" : "border-zinc-300 text-zinc-700 hover:border-zinc-400"}`}>
      {on && "✓ "}{children}
    </button>
  );
}

function BrokerCard({ b }: { b: Broker }) {
  const ranks = (Object.entries(b.ranks) as [RankingKey, number][]).sort((x, y) => x[1] - y[1]);
  const phone = b.phones[0]?.split(/[,/]/)[0].trim();
  return (
    <li id={`broker-${b.code}`} className={`scroll-mt-24 rounded-xl border bg-white p-4 ${b.active ? "border-zinc-200" : "border-rose-200 bg-rose-50/30"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug">{b.name}</h3>
          <div className="mt-0.5 text-xs text-zinc-500">PSX #{b.code}{b.city && ` · ${b.city}`}</div>
        </div>
        <StatusBadge b={b} />
      </div>

      {(b.online || ranks.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {b.online && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">Opens accounts online</span>}
          {ranks.slice(0, 3).map(([key, rank]) => (
            <span key={key} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-900">#{rank} {RANK_LABEL[key]}</span>
          ))}
        </div>
      )}

      {b.trading_only && b.active && (
        <p className="mt-2 text-xs text-zinc-600">Trading Only: it places your orders, and a separate clearing firm keeps your shares and settles trades.</p>
      )}
      {!b.active && <p className="mt-2 text-xs text-rose-800">PSX lists this broker as &ldquo;{b.status.toLowerCase()}&rdquo;. Don&apos;t open a new account here.</p>}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
        {b.website && b.active && (
          <a href={b.website} target="_blank" rel="nofollow noopener noreferrer" className="font-medium text-emerald-700 hover:underline">Website ↗</a>
        )}
        {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-zinc-700 tabular-nums hover:underline">{phone}</a>}
        {b.email && <a href={`mailto:${b.email}`} className="min-w-0 truncate text-zinc-700 hover:underline">{b.email}</a>}
      </div>
      {(b.address || b.licence) && (
        <details className="mt-2 text-xs text-zinc-500">
          <summary className="cursor-pointer select-none">Address and licence</summary>
          {b.address && <p className="mt-1">{b.address}{b.city && `, ${b.city}`}</p>}
          {b.licence && <p className="mt-0.5">Licence: {b.licence}</p>}
          {b.phones.length > 1 && <p className="mt-0.5">Phone: {b.phones.join(" · ")}</p>}
        </details>
      )}
    </li>
  );
}

function StatusBadge({ b }: { b: Broker }) {
  if (!b.active) return <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">{b.status}</span>;
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">
      <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />{b.trading_only ? "Trading Only" : "Active"}
    </span>
  );
}
