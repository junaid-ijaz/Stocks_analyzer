"use client";

import Link from "next/link";
import { useState } from "react";
import type { Peer } from "@/lib/api";

const HIGHLIGHT = "#257de0"; // categorical slot 1
const MAX_BARS = 14;
const MUTED = "#d4d4d8"; // zinc-300

type Metric = "pe" | "quality_score" | "upside_pct";
const METRICS: { key: Metric; label: string; note: string }[] = [
  { key: "pe", label: "P/E", note: "Lower = cheaper for each rupee of earnings" },
  { key: "quality_score", label: "Financial health", note: "Score out of 100" },
  { key: "upside_pct", label: "Gap to fair value", note: "Positive = below estimated fair value" },
];

/** Horizontal bars comparing one company with its sector; the company is highlighted, peers gray. */
export default function PeerChart({ symbol, peers }: { symbol: string; peers: Peer[] }) {
  const [metric, setMetric] = useState<Metric>("pe");
  const [hover, setHover] = useState<string | null>(null);

  const rows = peers
    .filter((p) => p[metric] != null && (metric !== "pe" || (p.pe! > 0 && p.pe! < 60)))
    .map((p) => ({ ...p, value: p[metric] as number }))
    .sort((a, b) => b.value - a.value);

  if (peers.length < 2) {
    return <p className="text-sm text-zinc-500">No other PSX companies in this sector to compare with.</p>;
  }

  // Big sectors have 50+ companies: draw the largest, plus this one.
  const largest = new Set([...rows].sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0)).slice(0, MAX_BARS).map((r) => r.symbol));
  const shown = rows.filter((r) => r.symbol === symbol || largest.has(r.symbol));
  const values = rows.map((r) => r.value);
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const min = Math.min(0, median, ...shown.map((r) => r.value));
  const max = Math.max(0, median, ...shown.map((r) => r.value));
  const span = max - min || 1;
  const x = (v: number) => ((v - min) / span) * 100;
  const fmt = (v: number) => (metric === "upside_pct" ? `${v > 0 ? "+" : ""}${v.toFixed(0)}%` : metric === "pe" ? v.toFixed(1) : v.toFixed(0));
  const m = METRICS.find((mm) => mm.key === metric)!;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {METRICS.map((mm) => (
          <button
            key={mm.key}
            onClick={() => setMetric(mm.key)}
            className={`rounded-full px-3 py-1 text-xs ${mm.key === metric ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}
          >
            {mm.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-3 text-xs text-zinc-500">
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: HIGHLIGHT }} />{symbol}</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: MUTED }} />Sector peers</span>
          <span className="flex items-center gap-1"><span className="h-3 w-px bg-zinc-800" />Median {fmt(median)}</span>
        </span>
      </div>

      <div className="relative space-y-0.5" role="img" aria-label={`${m.label} of ${symbol} compared with ${rows.length - 1} sector peers`}>
        {/* median line */}
        <div className="pointer-events-none absolute inset-y-0 left-16 right-14">
          <div className="absolute inset-y-0 w-px bg-zinc-800/70" style={{ left: `${x(median)}%` }} />
          {min < 0 && <div className="absolute inset-y-0 w-px bg-zinc-300" style={{ left: `${x(0)}%` }} />}
        </div>
        {shown.map((r) => {
          const self = r.symbol === symbol;
          const left = Math.min(x(0), x(r.value));
          const width = Math.max(Math.abs(x(r.value) - x(0)), 0.5);
          return (
            <Link
              key={r.symbol}
              href={`/stock/${r.symbol}`}
              onMouseEnter={() => setHover(r.symbol)}
              onMouseLeave={() => setHover(null)}
              className="group flex h-8 items-center text-sm"
              title={`${r.symbol} · ${r.name}: ${m.label} ${fmt(r.value)}`}
            >
              <span className={`w-16 shrink-0 truncate ${self ? "font-semibold text-zinc-900" : "text-zinc-600 group-hover:text-zinc-900"}`}>{r.symbol}</span>
              <span className="relative h-full flex-1">
                <span
                  className="absolute top-1/2 h-4 -translate-y-1/2 rounded-[3px] transition-opacity"
                  style={{
                    left: `${left}%`,
                    width: `${width}%`,
                    background: self ? HIGHLIGHT : MUTED,
                    opacity: hover && hover !== r.symbol && !self ? 0.6 : 1,
                  }}
                />
              </span>
              <span className={`w-14 shrink-0 text-right tabular-nums ${self || hover === r.symbol ? "text-zinc-900" : "text-zinc-400"}`}>
                {fmt(r.value)}
              </span>
            </Link>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-zinc-500">{m.note}. {rows.length > shown.length ? `Showing ${symbol} and the largest of ${rows.length} companies in the sector; the median covers all of them` : "PSX companies in the same sector"}. Click a bar to open it.</p>
    </div>
  );
}
