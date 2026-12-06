"use client";

import Link from "next/link";
import { useState } from "react";
import type { Peer } from "@/lib/api";
import { fmt, pct } from "@/lib/format";
import type { TermKey } from "@/lib/glossary";
import Explain from "./Explain";

type Key = "price" | "pe" | "eps_growth_pct" | "roe_pct" | "dividend_yield_pct" | "debt_to_equity" | "quality_score" | "upside_pct";
const COLS: { key: Key; label: string; term?: TermKey; best?: "high" | "low"; show: (n: number) => string }[] = [
  { key: "price", label: "Price", show: (n) => fmt(n) },
  { key: "pe", label: "P/E", term: "pe", best: "low", show: (n) => fmt(n, 1) },
  { key: "eps_growth_pct", label: "EPS growth", term: "epsGrowth", best: "high", show: (n) => pct(n, 0) },
  { key: "roe_pct", label: "ROE", term: "roe", best: "high", show: (n) => pct(n, 0, false) },
  { key: "dividend_yield_pct", label: "Dividend", term: "dividendYield", best: "high", show: (n) => pct(n, 1, false) },
  { key: "debt_to_equity", label: "Debt", term: "debt", best: "low", show: (n) => fmt(n) },
  { key: "quality_score", label: "Health", term: "health", best: "high", show: (n) => fmt(n, 0) },
  { key: "upside_pct", label: "Gap to fair value", term: "gap", best: "high", show: (n) => pct(n, 0) },
];

export default function PeerTable({ symbol, peers }: { symbol: string; peers: Peer[] }) {
  const [chosen, setChosen] = useState(() => [symbol, ...peers.filter((p) => p.symbol !== symbol).slice(0, 4).map((p) => p.symbol)]);
  if (peers.length < 2) return null;
  const rows = chosen.map((s) => peers.find((p) => p.symbol === s)).filter((p): p is Peer => p != null);
  const cols = COLS.filter((c) => peers.some((p) => p[c.key] != null));
  const extreme = (c: (typeof COLS)[number]) => {
    const v = rows.map((r) => r[c.key]).filter((n): n is number => n != null);
    if (!c.best || v.length < 2 || Math.min(...v) === Math.max(...v)) return null;
    const [lo, hi] = [Math.min(...v), Math.max(...v)];
    return c.best === "high" ? { best: hi, worst: lo } : { best: lo, worst: hi };
  };
  return (
    <div className="mb-6">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm tabular-nums">
          <thead className="text-xs text-zinc-500">
            <tr><th className="pb-2 text-left font-normal">Company</th>{cols.map((c) => <th key={c.key} className="pb-2 text-right font-normal">{c.label}{c.term && <Explain term={c.term} />}</th>)}<th /></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => (
              <tr key={r.symbol} className={r.symbol === symbol ? "bg-zinc-50 font-semibold" : ""}>
                <td className="py-2 pl-1"><Link href={`/stock/${r.symbol}`} className="hover:underline" title={r.name}>{r.symbol}</Link></td>
                {cols.map((c) => {
                  const v = r[c.key], e = extreme(c);
                  const tone = v == null || !e ? "" : v === e.best ? "text-emerald-700" : v === e.worst ? "text-rose-600" : "";
                  return (
                    <td key={c.key} className={`py-2 text-right ${tone}`}>
                      {v == null ? <span className="text-zinc-400">—</span> : `${c.key === "dividend_yield_pct" && r.dividend_yield_is_minimum ? "≥ " : ""}${c.show(v)}`}
                      {c.key === "quality_score" && v != null && r.quality_limited && <div className="text-[10px] font-normal text-amber-700">Limited data</div>}
                      {tone && <span className="sr-only">{v === e!.best ? " strongest" : " weakest"}</span>}
                    </td>
                  );
                })}
                <td className="w-8 text-right">{r.symbol !== symbol && <button type="button" aria-label={`Remove ${r.symbol}`} onClick={() => setChosen(chosen.filter((s) => s !== r.symbol))} className="px-1 text-zinc-400 hover:text-zinc-700">×</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
        <select aria-label="Add a company to compare" value="" onChange={(e) => setChosen([...chosen, e.target.value])} className="w-44 max-w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-zinc-700">
          <option value="" disabled>+ Add a company</option>
          {peers.filter((p) => !chosen.includes(p.symbol)).map((p) => <option key={p.symbol} value={p.symbol}>{p.symbol} · {p.name}</option>)}
        </select>
        <span>Green: strongest of these on that measure. Red: weakest. The greenest row isn&apos;t automatically the best buy. A dash means we don&apos;t have the figure yet; opening that company&apos;s page may load it.</span>
      </div>
    </div>
  );
}
