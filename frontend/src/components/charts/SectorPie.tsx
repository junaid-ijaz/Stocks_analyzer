"use client";

import { useState } from "react";

// Colour-blind-checked order. Neighbouring slices stay easy to tell apart.
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"];
const REST = "#a1a1aa";
const R = 96;

type Slice = { name: string; weight: number; symbols: string[]; color: string };

const point = (turn: number) => `${(R * Math.sin(turn * 2 * Math.PI)).toFixed(2)} ${(-R * Math.cos(turn * 2 * Math.PI)).toFixed(2)}`;

/** Share of money per sector, biggest first, clockwise from the top. Small ones past the seventh share a slice. */
export default function SectorPie({ sectors }: { sectors: { name: string; weight: number; symbols: string[] }[] }) {
  const [active, setActive] = useState<string | null>(null);
  const fits = sectors.length <= COLORS.length;
  const slices: Slice[] = (fits ? sectors : sectors.slice(0, COLORS.length - 1)).map((s, i) => ({ ...s, color: COLORS[i] }));
  if (!fits) {
    const rest = sectors.slice(COLORS.length - 1);
    slices.push({ name: `${rest.length} smaller sectors`, weight: rest.reduce((t, s) => t + s.weight, 0), symbols: rest.flatMap((s) => s.symbols), color: REST });
  }
  const total = slices.reduce((t, s) => t + s.weight, 0);
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((t, s) => t + s.weight, 0) / total);
  const shown = (n: number) => (n < 0.5 ? "<1" : n.toFixed(0));
  const on = slices.find((s) => s.name === active);

  return (
    <div>
      <div className="flex flex-col items-center gap-5 sm:flex-row">
        <svg viewBox="-100 -100 200 200" role="img" aria-label={`Pie chart: ${slices.map((s) => `${s.name} ${shown(s.weight)}%`).join(", ")}`} className="w-44 shrink-0">
          {slices.map((s, i) => {
            const start = starts[i], end = start + s.weight / total;
            const common = { fill: s.color, opacity: active && active !== s.name ? 0.35 : 1, className: "cursor-pointer transition-opacity", onPointerEnter: () => setActive(s.name), onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType === "mouse") setActive(null); } };
            return slices.length === 1
              ? <circle key={s.name} r={R} {...common} />
              : <path key={s.name} d={`M0 0L${point(start)}A${R} ${R} 0 ${end - start > 0.5 ? 1 : 0} 1 ${point(end)}Z`} stroke="#fff" strokeWidth="2" strokeLinejoin="round" {...common} />;
          })}
        </svg>
        <ul className="w-full min-w-0 text-sm">
          {slices.map((s) => (
            <li key={s.name} onPointerEnter={() => setActive(s.name)} onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }} className={`-mx-2 flex items-center gap-2 rounded-md px-2 py-1 ${active === s.name ? "bg-zinc-100" : ""}`}>
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              <span className="tabular-nums text-zinc-600">{shown(s.weight)}%</span>
            </li>
          ))}
        </ul>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-xs text-zinc-500">{on ? <><b className="font-semibold text-zinc-800">{on.name}:</b> {on.symbols.join(", ")}</> : "Point at or tap a slice to see the companies in it."}</p>
    </div>
  );
}
