"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MarketRow } from "@/lib/api";
import { changeColor, fmt, gradeColor, pct, rs } from "@/lib/format";
import { searchCompanies, sectorLabel } from "@/lib/search";
import { StarToggle } from "./WatchButtons";
import { ShariahMark, ValuationBadge } from "./Badge";

type SortKey = "symbol" | "price" | "change_pct" | "market_cap" | "pe" | "upside_pct" | "quality_score" | "dividend_yield_pct";

const PRESETS: { name: string; test: (r: MarketRow) => boolean }[] = [
  { name: "No filter", test: () => true },
  { name: "Undervalued & strong", test: (r) => r.valuation_label === "Undervalued" && r.valuation_confidence !== "Low" && (r.quality_score ?? 0) >= 70 },
  { name: "Undervalued", test: (r) => r.valuation_label === "Undervalued" },
  { name: "Strong fundamentals", test: (r) => (r.quality_score ?? 0) >= 70 },
  { name: "Overvalued", test: (r) => r.valuation_label === "Overvalued" },
  { name: "Near 52-week low", test: (r) => r.range_position_pct != null && r.range_position_pct <= 20 },
  { name: "Shariah compliant", test: (r) => r.shariah === true },
  { name: "Pays dividends", test: (r) => r.dividend_status === "Pays dividends" },
];

const PAGE = 100; // rows shown before "Show more"

const COLUMNS: { key: SortKey; label: string; right?: boolean }[] = [
  { key: "symbol", label: "Company" },
  { key: "price", label: "Price", right: true },
  { key: "change_pct", label: "Today", right: true },
  { key: "market_cap", label: "Market cap", right: true },
  { key: "pe", label: "P/E", right: true },
  { key: "upside_pct", label: "To fair value", right: true },
  { key: "quality_score", label: "Health", right: true },
  { key: "dividend_yield_pct", label: "Div. yield", right: true },
];

export default function MarketTable({ rows, initialSector = "" }: { rows: MarketRow[]; initialSector?: string }) {
  const [limit, setLimit] = useState(PAGE);
  const [preset, setPreset] = useState(0);
  const [sector, setSector] = useState(() => (rows.some((r) => r.sector === initialSector) ? initialSector : ""));
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "market_cap", desc: true });

  const sectors = useMemo(
    () => [...new Set(rows.map((r) => r.sector).filter(Boolean) as string[])].sort(),
    [rows],
  );

  const visible = useMemo(() => {
    const out = (query.trim() ? searchCompanies(rows, query) : rows).filter(
      (r) =>
        PRESETS[preset].test(r) &&
        (!sector || r.sector === sector),
    );
    const dir = sort.desc ? -1 : 1;
    return out.sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, preset, sector, query, sort]);

  // Arriving from an industry search: go straight to the filtered table.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initialSector) top.current?.scrollIntoView();
  }, [initialSector]);

  return (
    <div ref={top} className="scroll-mt-20 rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 p-3">
        {PRESETS.map((p, i) => (
          <button
            key={p.name}
            onClick={() => setPreset(i)}
            className={`rounded-full px-3 py-1 text-sm ${i === preset ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}
          >
            {p.name}
          </button>
        ))}
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="ml-auto rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm"
          aria-label="Sector"
        >
          <option value="">All sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>{sectorLabel(s)}</option>
          ))}
        </select>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by name or symbol"
          aria-label="Filter companies"
          className="w-52 rounded-md border border-zinc-300 px-2 py-1 text-sm"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className={`px-3 py-2 font-medium ${c.right ? "text-right" : "text-left"}`}>
                  <button
                    onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== "symbol" }))}
                    className="uppercase hover:text-zinc-900"
                  >
                    {c.label}
                    {sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                  </button>
                </th>
              ))}
              <th className="px-3 py-2 text-left font-medium">Valuation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {visible.slice(0, limit).map((r) => (
              <tr key={r.symbol} className="hover:bg-zinc-50">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5">
                  <StarToggle symbol={r.symbol} />
                  <Link href={`/stock/${r.symbol}`} className="group block">
                    <span className="font-semibold text-zinc-900 group-hover:text-emerald-700">{r.symbol}</span>
                    {r.shariah && <ShariahMark />}
                    {r.volume === 0 && <span title="No shares traded in the latest session, so the price may be old" className="ml-1.5 text-xs text-amber-600">no trades</span>}
                    <span className="block max-w-[16rem] truncate text-xs text-zinc-500">{r.name}</span>
                  </Link>
                  </div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{fmt(r.price)}</td>
                <td className={`px-3 py-2 text-right tabular-nums ${changeColor(r.change_pct)}`}>{pct(r.change_pct, 2)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-zinc-600">{rs(r.market_cap)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmt(r.pe, 1)}</td>
                <td className={`px-3 py-2 text-right tabular-nums ${changeColor(r.upside_pct)}`}>{pct(r.upside_pct, 0)}</td>
                <td className={`px-3 py-2 text-right font-semibold tabular-nums ${gradeColor(r.quality_score)}`}>
                  {r.quality_score ?? "—"}
                  {r.quality_limited && r.quality_score != null && <div title="Debt and cash data aren't available, so this score is capped at 69" className="whitespace-nowrap text-[10px] font-normal text-amber-700">Limited data</div>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {r.dividend_yield_pct != null ? (
                    <span title={r.dividend_yield_is_minimum ? "At least: earlier dividends this year may be missing" : undefined}>
                      {r.dividend_yield_is_minimum ? "≥" : ""}{r.dividend_yield_pct.toFixed(1)}%
                    </span>
                  ) : r.dividend_status === "Pays dividends" ? (
                    <span className="text-xs text-emerald-700" title="Pays dividends; amount not read yet">Pays</span>
                  ) : r.dividend_status === "No recent dividend" ? (
                    <span className="text-xs text-zinc-500">None</span>
                  ) : (
                    <span className="text-zinc-400" title="Not known yet">—</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <ValuationBadge label={r.valuation_label} />
                  {r.valuation_confidence === "Low" && (
                    <span title="Low confidence: unstable earnings or short history" className="ml-1.5 text-xs text-amber-600">low conf.</span>
                  )}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-zinc-500">No companies match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-zinc-200 px-3 py-3 text-sm text-zinc-500">
        <span>Showing {Math.min(limit, visible.length)} of {visible.length}</span>
        {visible.length > limit && (
          <button onClick={() => setLimit((n) => n + PAGE)} className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-zinc-700 hover:bg-zinc-50">
            Show more
          </button>
        )}
      </div>
    </div>
  );
}
