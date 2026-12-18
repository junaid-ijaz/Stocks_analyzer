"use client";

import { useState } from "react";
import { KINDS, SECTIONS, type BrandKind, type Deal, type Section } from "@/lib/api";
import { DISCOUNTS, FilterBar, FilterSelect, type Discount } from "./Filters";
import { Chip, DealGrid } from "./Sale";

const PAGE = 48;

const SORTS = [
  { key: "off", label: "Biggest discount" },
  { key: "saving", label: "Biggest saving" },
  { key: "cheap", label: "Lowest price" },
  { key: "dear", label: "Highest price" },
] as const;
type Sort = (typeof SORTS)[number]["key"];

/** Price bands in rupees: [from, to). */
const PRICES = [
  { key: "any", label: "Any", range: [0, Infinity] },
  { key: "u2", label: "Under Rs 2,000", range: [0, 2000] },
  { key: "2-5", label: "Rs 2,000 – 5,000", range: [2000, 5000] },
  { key: "5-10", label: "Rs 5,000 – 10,000", range: [5000, 10000] },
  { key: "10+", label: "Rs 10,000 and up", range: [10000, Infinity] },
] as const;
type Price = (typeof PRICES)[number]["key"];

const TYPES = [{ key: "all", label: "All brands" }, ...KINDS] as const;
type Kind = "all" | BrandKind;

export type DealBrand = { slug: string; name: string; kind?: BrandKind };

/** Every brand's best deals, with filters for who, how much off, price, kind of brand and brand. */
export default function DealFinder({ deals, brands }: { deals: Deal[]; brands: DealBrand[] }) {
  const [section, setSection] = useState<Section | null>(null);
  const [minOff, setMinOff] = useState<Discount>("0");
  const [band, setBand] = useState<Price>("any");
  const [kind, setKind] = useState<Kind>("all");
  const [brand, setBrand] = useState("");
  const [sort, setSort] = useState<Sort>("off");
  const [shown, setShown] = useState(PAGE);

  const kindOf = new Map(brands.map((b) => [b.slug, b.kind]));
  const [lo, hi] = PRICES.find((p) => p.key === band)!.range;
  const min = Number(minOff) / 100;
  const saving = (d: Deal) => (d.was ?? d.price) - d.price;
  const list = deals
    .filter((d) => (section == null || d.section === section) && (!brand || d.brand === brand) && d.off >= min
      && d.price >= lo && d.price < hi && (kind === "all" || kindOf.get(d.brand) === kind))
    .sort((a, b) =>
      sort === "saving" ? saving(b) - saving(a)
      : sort === "cheap" ? a.price - b.price
      : sort === "dear" ? b.price - a.price
      : b.off - a.off || a.price - b.price);

  // Every change starts the list again from the top.
  const set = <T,>(f: (v: T) => void) => (v: T) => { f(v); setShown(PAGE); };
  const brandOptions = [{ key: "", label: "All" }, ...brands.filter((b) => kind === "all" || b.kind === kind).map((b) => ({ key: b.slug, label: b.name }))];
  const active = [section != null, min > 0, band !== "any", kind !== "all", brand !== ""].filter(Boolean).length;
  const clear = () => { setSection(null); setMinOff("0"); setBand("any"); setKind("all"); setBrand(""); setShown(PAGE); };

  return (
    <div className="space-y-8">
      <FilterBar
        active={active}
        inPanel={active - (section != null ? 1 : 0)}
        onClear={clear}
        summary={<><span className="font-medium text-ink">{list.length.toLocaleString("en-PK")}</span> {list.length === 1 ? "piece" : "pieces"}</>}
        chips={<>
          <Chip on={section == null} onClick={() => set(setSection)(null)}>Everyone</Chip>
          {SECTIONS.map((s) => <Chip key={s.key} on={section === s.key} onClick={() => set(setSection)(s.key)}>{s.label}</Chip>)}
        </>}
      >
        <FilterSelect label="Off" value={minOff} options={DISCOUNTS} onChange={set(setMinOff)} all="0" />
        <FilterSelect label="Price" value={band} options={PRICES} onChange={set(setBand)} all="any" />
        <FilterSelect label="Type" value={kind} options={TYPES} onChange={set((k: Kind) => { setKind(k); setBrand(""); })} all="all" />
        <FilterSelect label="Brand" value={brand} options={brandOptions} onChange={set(setBrand)} all="" />
        <FilterSelect label="Sort" value={sort} options={SORTS} onChange={setSort} />
      </FilterBar>
      {list.length ? <DealGrid deals={list.slice(0, shown)} /> : (
        <p className="rounded-2xl border border-line bg-surface p-8 text-muted">
          Nothing matches these filters right now.{" "}
          <button type="button" onClick={clear} className="cursor-pointer text-ink underline decoration-gold underline-offset-4">Clear the filters</button>
        </p>
      )}
      {list.length > shown && (
        <div className="flex justify-center pt-4">
          <button type="button" onClick={() => setShown(shown + PAGE)} className="cursor-pointer rounded-full border border-ink px-8 py-3 text-sm font-medium transition-colors hover:bg-ink hover:text-canvas">Show more</button>
        </div>
      )}
    </div>
  );
}
