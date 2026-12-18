"use client";

import { useState } from "react";
import { SECTIONS, type Deal, type Section } from "@/lib/api";
import { DealGrid } from "./Sale";

const PAGE = 48;
const SORTS = { off: "Biggest discount", cheap: "Lowest price" } as const;

/** Every brand's best deals, filtered by what you're shopping for. */
export default function DealFinder({ deals, brands }: { deals: Deal[]; brands: { slug: string; name: string }[] }) {
  const [section, setSection] = useState<Section | null>(null);
  const [brand, setBrand] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("off");
  const [shown, setShown] = useState(PAGE);

  const list = deals
    .filter((d) => (section == null || d.section === section) && (!brand || d.brand === brand))
    .sort((a, b) => (sort === "off" ? b.off - a.off || a.price - b.price : a.price - b.price));
  const reset = () => setShown(PAGE);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="What are you shopping for?" className="flex flex-wrap gap-1.5">
          {[{ key: null, label: "Everything" }, ...SECTIONS].map((s) => (
            <button key={s.label} type="button" aria-pressed={section === s.key} onClick={() => { setSection(s.key); reset(); }}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${section === s.key ? "border-emerald-600 bg-emerald-600 font-medium text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"}`}>
              {s.label}
            </button>
          ))}
        </div>
        <select aria-label="Brand" value={brand} onChange={(e) => { setBrand(e.target.value); reset(); }} className="rounded-lg border border-zinc-300 bg-white py-1.5 pl-3 text-sm">
          <option value="">All brands</option>
          {brands.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} className="rounded-lg border border-zinc-300 bg-white py-1.5 pl-3 text-sm">
          {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      <p className="text-sm text-zinc-600" aria-live="polite">{list.length} {list.length === 1 ? "deal" : "deals"}</p>
      {list.length ? <DealGrid deals={list.slice(0, shown)} /> : <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">No deals here right now.</p>}
      {list.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full cursor-pointer rounded-lg border border-zinc-200 bg-white py-2.5 text-sm font-medium hover:bg-zinc-50">Show more</button>
      )}
    </div>
  );
}
