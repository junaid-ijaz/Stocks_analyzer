"use client";

import { useState } from "react";
import type { MarketRow } from "@/lib/api";

const UP = "#059669"; // emerald-600, matches gains elsewhere in the app
const DOWN = "#e11d48"; // rose-600

/** Today's move per sector, weighted by market cap. Bars grow left (down) or right (up) from zero. */
export default function SectorMoves({ rows }: { rows: MarketRow[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const bySector = new Map<string, { cap: number; weighted: number; count: number }>();
  for (const r of rows) {
    if (!r.sector || r.change_pct == null || !r.market_cap) continue;
    const s = bySector.get(r.sector) ?? { cap: 0, weighted: 0, count: 0 };
    s.cap += r.market_cap;
    s.weighted += r.change_pct * r.market_cap;
    s.count += 1;
    bySector.set(r.sector, s);
  }
  const sectors = [...bySector.entries()]
    .map(([name, s]) => ({ name, change: s.weighted / s.cap, count: s.count, cap: s.cap }))
    .sort((a, b) => b.change - a.change);

  if (sectors.length === 0) return <p className="text-sm text-zinc-500">Sector data appears once companies have been analysed.</p>;

  const extent = Math.max(0.5, ...sectors.map((s) => Math.abs(s.change)));
  // By default: the 7 best and 7 worst sectors.
  const visible = showAll || sectors.length <= 14 ? sectors : [...sectors.slice(0, 7), ...sectors.slice(-7)];
  return (
    <div>
    <div className="space-y-0.5" role="img" aria-label="Today's price change by sector, weighted by market cap">
      {visible.map((s, i) => {
        const gap = !showAll && sectors.length > 14 && i === 7;
        const width = (Math.abs(s.change) / extent) * 50;
        return (
          <div
            key={s.name}
            className={`flex h-8 items-center gap-2 text-sm ${gap ? "mt-2 h-8 border-t border-zinc-200 pt-2" : ""}`}
            onMouseEnter={() => setHover(s.name)}
            onMouseLeave={() => setHover(null)}
            title={`${s.name.toLowerCase()}: ${s.change > 0 ? "+" : ""}${s.change.toFixed(2)}% (${s.count} companies)`}
          >
            <span className={`w-56 shrink-0 truncate capitalize ${hover === s.name ? "text-zinc-900" : "text-zinc-600"}`}>{s.name.toLowerCase()}</span>
            <span className="relative h-full flex-1">
              <span className="absolute inset-y-0 left-1/2 w-px bg-zinc-300" />
              <span
                className="absolute top-1/2 h-4 -translate-y-1/2"
                style={{
                  left: s.change >= 0 ? "50%" : `${50 - width}%`,
                  width: `${Math.max(width, 0.4)}%`,
                  background: s.change >= 0 ? UP : DOWN,
                  borderRadius: s.change >= 0 ? "0 3px 3px 0" : "3px 0 0 3px",
                }}
              />
            </span>
            <span className="w-14 shrink-0 text-right tabular-nums text-zinc-700">
              {s.change > 0 ? "+" : ""}{s.change.toFixed(2)}%
            </span>
          </div>
        );
      })}
    </div>
    {sectors.length > 14 && (
      <button onClick={() => setShowAll((v) => !v)} className="mt-3 text-xs text-zinc-600 underline hover:text-zinc-900">
        {showAll ? "Show top and bottom 7" : `Show all ${sectors.length} sectors`}
      </button>
    )}
    </div>
  );
}
