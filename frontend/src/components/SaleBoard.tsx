"use client";

import { useState } from "react";
import { KINDS, SECTIONS, type BrandKind, type BrandSale, type OtherShop, type Section } from "@/lib/api";
import { DISCOUNTS, FilterBar, FilterSearch, FilterSelect, type Discount } from "./Filters";
import { BrandCard, BrandTile, Chip, SectionHead, ShopTile } from "./Sale";
import SuggestBrand from "./SuggestBrand";

/** Letters only, for matching "j." to "J." and "gul ahmed" to "Gul Ahmed". */
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const SORTS = [
  { key: "off", label: "Biggest discount" },
  { key: "most", label: "Most reduced" },
  { key: "new", label: "Newest sale" },
  { key: "az", label: "A to Z" },
] as const;
type Sort = (typeof SORTS)[number]["key"];

const TYPES = [{ key: "all", label: "All brands" }, ...KINDS] as const;
type Kind = "all" | BrandKind;

const TILES = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5";

/** Every brand, on sale first, with filters for who you're shopping for, how big the discount, and the kind of brand. */
export default function SaleBoard({ brands, elsewhere = [], cities = [] }: { brands: BrandSale[]; elsewhere?: OtherShop[]; cities?: string[] }) {
  const [section, setSection] = useState<Section | null>(null);
  const [minOff, setMinOff] = useState<Discount>("0");
  const [kind, setKind] = useState<Kind>("all");
  // "" anywhere, "shops" has shops of its own, "online" online only, or a city
  const [place, setPlace] = useState("");
  const city = place === "shops" || place === "online" ? "" : place;
  const [sort, setSort] = useState<Sort>("off");
  const [query, setQuery] = useState("");

  const q = plain(query);
  const min = Number(minOff);
  const named = (name: string) => !q || plain(name).includes(q);
  /** The brand's biggest discount for who you're shopping for. */
  const offFor = (b: BrandSale) => (section ? b.sale?.sections.find((x) => x.name === section)?.max_off ?? 0 : b.sale?.max_off ?? 0);
  const reducedFor = (b: BrandSale) => (section ? b.sale?.sections.find((x) => x.name === section)?.items ?? 0 : b.sale?.on_sale_items ?? 0);

  const shown = brands.filter((b) =>
    (section == null || b.sections.includes(section)) && (kind === "all" || b.kind === kind) && (place === "" || (place === "shops" ? !!b.shops : place === "online" ? b.shops === false : !!b.cities?.includes(place))) && named(b.name) && (min === 0 || offFor(b) >= min));
  const onSale = (b: BrandSale) => b.sale?.status === "sale" && reducedFor(b) > 0;
  const saleNow = shown.filter(onSale).sort((a, b) =>
    sort === "most" ? reducedFor(b) - reducedFor(a)
    : sort === "new" ? (b.since?.started_at ?? "").localeCompare(a.since?.started_at ?? "")
    : sort === "az" ? a.name.localeCompare(b.name)
    : offFor(b) - offFor(a) || reducedFor(b) - reducedFor(a));
  const rest = shown.filter((b) => !onSale(b));
  // We know nothing about these shops' prices or kind: they only match a search by name.
  const others = section == null && min === 0 && kind === "all" && !place ? elsewhere.filter((e) => named(e.name)) : [];

  const active = [section != null, min > 0, kind !== "all", place !== "", q !== ""].filter(Boolean).length;
  const clear = () => { setSection(null); setMinOff("0"); setKind("all"); setPlace(""); setQuery(""); };
  // Brands whose store list we couldn't read: left out of a city's list, and we say so.
  const unknown = brands.filter((b) => (city ? !b.cities?.length : b.shops == null)).length;
  const placeOptions = [
    { key: "", label: "Anywhere" },
    { key: "shops", label: "Has shops" },
    { key: "online", label: "Online only" },
    ...cities.map((c) => ({ key: c, label: c })),
  ];
  const label = section ? SECTIONS.find((s) => s.key === section)!.label : null;
  const scope = [label, city ? `in ${city}` : place === "online" ? "online only" : place === "shops" ? "with shops" : ""]
    .filter(Boolean).join(" "); // "Women in Lahore"

  return (
    <div className="space-y-16">
      <FilterBar
        active={active}
        inPanel={active - (section != null ? 1 : 0)}
        onClear={clear}
        summary={<><span className="font-medium text-ink">{saleNow.length}</span> on sale · {rest.length} {min ? <>with <span className="hidden sm:inline">smaller </span>markdowns</> : "not on sale"}</>}
        chips={<>
          <Chip on={section == null} onClick={() => setSection(null)}>Everyone</Chip>
          {SECTIONS.map((s) => <Chip key={s.key} on={section === s.key} onClick={() => setSection(s.key)}>{s.label}</Chip>)}
        </>}
      >
        <FilterSelect label="Off" value={minOff} options={DISCOUNTS} onChange={setMinOff} all="0" />
        <FilterSelect label="Type" value={kind} options={TYPES} onChange={setKind} all="all" />
        <FilterSelect label="Where" value={place} options={placeOptions} onChange={setPlace} all="" />
        <FilterSelect label="Sort" value={sort} options={SORTS} onChange={setSort} />
        <FilterSearch value={query} onChange={setQuery} placeholder="Find a brand" />
      </FilterBar>

      {place && (
        <p className="-mt-8 max-w-3xl text-sm leading-relaxed text-muted">
          {city ? <>Brands with their own shop in {city}, from the store list on each brand&apos;s site. {unknown} brands
            don&apos;t publish a list we can read, so they aren&apos;t here even if they have a shop in {city}.</>
          : place === "online" ? <>Brands that say on their own site that they sell only online. We couldn&apos;t tell for {unknown} brands,
            so some of them may be online only too.</>
          : <>Brands with shops of their own, from each brand&apos;s site. We couldn&apos;t tell for {unknown} brands.</>}{" "}
          In-store prices can differ from online ones. Every brand delivers across Pakistan.
        </p>
      )}

      {/* A search that finds nothing at all: the way to ask for the brand comes first. */}
      {q && saleNow.length + rest.length + others.length === 0 && <SuggestBrand name={query.trim()} />}

      <section aria-labelledby="on-sale">
        <SectionHead id="on-sale" eyebrow={scope ? `${scope}, on sale now` : "On sale now"}
          title={saleNow.length ? <>{saleNow.length} {saleNow.length === 1 ? "brand" : "brands"} with a sale on</> : "No sales match"} />
        {saleNow.length > 0 ? (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {saleNow.map((b, i) => <li key={b.slug} className="min-w-0"><BrandCard brand={b} index={i} /></li>)}
          </ul>
        ) : (
          <div className="rounded-2xl border border-line bg-surface p-8 text-muted">
            {active ? <>No brand has a sale on that matches these filters right now.{" "}
              <button type="button" onClick={clear} className="cursor-pointer text-ink underline decoration-gold underline-offset-4">Clear the filters</button></>
              : "None of these brands has a sale on right now. We look every few hours, so check back soon."}
          </div>
        )}
      </section>

      {rest.length > 0 && (
        <section aria-labelledby="not-on-sale">
          <SectionHead id="not-on-sale" eyebrow={min ? "Smaller markdowns" : "Worth watching"} title={min ? `A few pieces at ${min}% off or more` : "Not on sale yet"}>
            <span className="text-sm text-muted">{rest.length} {rest.length === 1 ? "brand" : "brands"}</span>
          </SectionHead>
          <ul className={TILES}>
            {rest.map((b) => <li key={b.slug} className="min-w-0"><BrandTile brand={b} /></li>)}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section aria-labelledby="elsewhere">
          <SectionHead id="elsewhere" eyebrow="Also in Pakistan" title="Brands we can't read yet" />
          <p className="-mt-4 mb-6 max-w-2xl text-muted">
            Their shops don&apos;t list prices in a way we can read, so we can&apos;t tell you whether they&apos;re on sale. Visit them directly.
          </p>
          <ul className={TILES}>
            {others.map((e) => <li key={e.url} className="min-w-0"><ShopTile name={e.name} url={e.url} slug={e.slug} /></li>)}
          </ul>
        </section>
      )}
      {q && saleNow.length + rest.length + others.length > 0 && <SuggestBrand name={query.trim()} />}
    </div>
  );
}
