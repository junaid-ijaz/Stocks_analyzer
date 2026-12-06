"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MarketRow } from "@/lib/api";

const HIGHLIGHT = "#257de0"; // categorical slot 1
const MUTED = "#a1a1aa"; // zinc-400
const W = 640, H = 460, PAD = { l: 40, r: 16, t: 16, b: 36 };
const X_MIN = -100, X_MAX = 150; // gap to fair value, %; outliers sit at the edge
const STRONG = 70, CHEAP = 20;

/**
 * One dot per company: across = gap to estimated fair value, up = quality score.
 * Top-right is "cheap and strong". Hollow dots are low-confidence valuations.
 */
export default function ValuationMap({ rows }: { rows: MarketRow[] }) {
  const router = useRouter();
  const [hover, setHover] = useState<MarketRow | null>(null);
  const points = rows.filter((r) => r.upside_pct != null && r.quality_score != null);

  if (points.length < 5) {
    return <p className="text-sm text-zinc-500">The map appears once companies have been analysed.</p>;
  }

  const clampX = (v: number) => Math.max(X_MIN, Math.min(X_MAX, v));
  const x = (v: number) => PAD.l + ((clampX(v) - X_MIN) / (X_MAX - X_MIN)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / 100) * (H - PAD.t - PAD.b);
  const inSweetSpot = (r: MarketRow) => r.upside_pct! >= CHEAP && r.quality_score! >= STRONG;
  const count = points.filter(inSweetSpot).length;

  // Labels for highlighted dots go right, unless near the right edge or
  // too close to another label, then left.
  const labelLeft = new Set<string>();
  const placed: { x: number; y: number; left: boolean }[] = [];
  for (const r of points.filter((p) => inSweetSpot(p) && p.valuation_confidence !== "Low")) {
    const px = x(r.upside_pct!), py = y(r.quality_score!);
    let left = px > W - 60;
    if (!left && placed.some((p) => !p.left && Math.abs(p.y - py) < 12 && Math.abs(p.x - px) < 50)) left = true;
    if (left) labelLeft.add(r.symbol);
    placed.push({ x: px, y: py, left });
  }

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-zinc-600">
        <span className="flex items-center gap-1.5"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill={HIGHLIGHT} /></svg>Cheap &amp; strong ({count})</span>
        <span className="flex items-center gap-1.5"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill={MUTED} /></svg>Other companies</span>
        <span className="flex items-center gap-1.5"><svg width="10" height="10"><circle cx="5" cy="5" r="3.5" fill="#fff" stroke={MUTED} strokeWidth="1.5" /></svg>Low-confidence valuation</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Financial health against gap to fair value for ${points.length} companies`}>
        {/* sweet-spot quadrant */}
        <rect x={x(CHEAP)} y={y(100)} width={x(X_MAX) - x(CHEAP)} height={y(STRONG) - y(100)} fill="#eff6ff" />
        <text x={x(X_MAX) - 6} y={y(100) + 14} textAnchor="end" className="fill-blue-700 text-[11px] font-medium">Cheap &amp; strong</text>

        {[0, 25, 50, 75, 100].map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#f4f4f5" />
            <text x={PAD.l - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-400 text-[10px]">{t}</text>
          </g>
        ))}
        {[-100, -50, 0, 50, 100, 150].map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={PAD.t} y2={H - PAD.b} stroke={t === 0 ? "#d4d4d8" : "#f4f4f5"} />
            <text x={x(t)} y={H - PAD.b + 14} textAnchor="middle" className="fill-zinc-400 text-[10px]">
              {t > 0 ? "+" : ""}{t}%{t === X_MAX ? "+" : ""}
            </text>
          </g>
        ))}
        <text x={(W + PAD.l) / 2} y={H - 4} textAnchor="middle" className="fill-zinc-500 text-[11px]">
          ← Expensive · Gap to estimated fair value · Cheap →
        </text>
        <text transform={`translate(11 ${(H - PAD.b + PAD.t) / 2}) rotate(-90)`} textAnchor="middle" className="fill-zinc-500 text-[11px]">
          Financial health
        </text>

        {points.map((r) => {
          const hot = inSweetSpot(r);
          const color = hot ? HIGHLIGHT : MUTED;
          const low = r.valuation_confidence === "Low";
          const active = hover?.symbol === r.symbol;
          return (
            <g key={r.symbol} className="cursor-pointer" onMouseEnter={() => setHover(r)} onMouseLeave={() => setHover(null)} onClick={() => router.push(`/stock/${r.symbol}`)}>
              <circle cx={x(r.upside_pct!)} cy={y(r.quality_score!)} r={10} fill="transparent" />
              <circle
                cx={x(r.upside_pct!)} cy={y(r.quality_score!)} r={active ? 6 : 4.5}
                fill={low ? "#fff" : color} stroke={low ? color : "#fff"} strokeWidth={low ? 1.5 : 1.5}
              />
              {hot && !low && count <= 15 && (
                <text
                  x={x(r.upside_pct!) + (labelLeft.has(r.symbol) ? -7 : 7)}
                  y={y(r.quality_score!)}
                  textAnchor={labelLeft.has(r.symbol) ? "end" : "start"}
                  dominantBaseline="middle"
                  className="pointer-events-none fill-zinc-700 text-[10px] font-medium"
                >
                  {r.symbol}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{
            left: `${(x(hover.upside_pct!) / W) * 100}%`,
            top: `${(y(hover.quality_score!) / H) * 100}%`,
            transform: `translate(${x(hover.upside_pct!) > W * 0.7 ? "-105%" : "12px"}, -50%)`,
          }}
        >
          <div className="font-semibold">{hover.symbol} <span className="font-normal text-zinc-500">{hover.name}</span></div>
          <div className="mt-1 tabular-nums">Gap to fair value: {hover.upside_pct! > 0 ? "+" : ""}{hover.upside_pct!.toFixed(0)}%</div>
          <div className="tabular-nums">Financial health: {hover.quality_score}</div>
          {hover.valuation_confidence && <div className="text-zinc-500">{hover.valuation_confidence} confidence</div>}
        </div>
      )}
    </div>
  );
}
