"use client";

import { useState } from "react";
import { SECTIONS, type BrandSale, type Section } from "@/lib/api";
import { BrandCard } from "./Sale";

/** Every brand, on sale first, with a filter for what you're shopping for. */
export default function SaleBoard({ brands }: { brands: BrandSale[] }) {
  const [section, setSection] = useState<Section | null>(null);
  const [all, setAll] = useState(false);

  const sells = (b: BrandSale) => section == null || b.sections.includes(section);
  // A section is "on sale" at a brand only if it has reduced items there.
  const onSale = (b: BrandSale) => b.sale?.status === "sale" && (section == null || b.sale.sections.some((x) => x.name === section));
  const shown = brands.filter(sells);
  const saleNow = shown.filter(onSale);
  const rest = shown.filter((b) => !onSale(b));

  return (
    <section aria-labelledby="brands" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="brands" className="text-lg font-semibold">
          {saleNow.length} of {shown.length} {section ? `${SECTIONS.find((s) => s.key === section)!.label.toLowerCase()}'s ` : ""}brands on sale
        </h2>
        <div role="group" aria-label="What are you shopping for?" className="flex flex-wrap gap-1.5">
          {[{ key: null, label: "Everything" }, ...SECTIONS].map((s) => (
            <button key={s.label} type="button" aria-pressed={section === s.key} onClick={() => setSection(s.key)}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${section === s.key ? "border-emerald-600 bg-emerald-600 font-medium text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"}`}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {saleNow.length > 0 ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {saleNow.map((b) => <li key={b.slug} className="min-w-0"><BrandCard brand={b} /></li>)}
        </ul>
      ) : (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">None of these brands is on sale right now. Check back soon: we look every few hours.</p>
      )}

      {rest.length > 0 && (
        <div>
          <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="cursor-pointer text-sm font-medium text-emerald-700 hover:text-emerald-800">
            {all ? "Hide" : "Show"} the {rest.length} {rest.length === 1 ? "brand" : "brands"} not on sale
          </button>
          {all && (
            <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((b) => <li key={b.slug} className="min-w-0"><BrandCard brand={b} /></li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
