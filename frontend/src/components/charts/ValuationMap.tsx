"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { MarketRow } from "@/lib/api";

const ACCENT = "#059669"; // emerald-600: the site's own colour marks the chosen group
const TINT = "#ecfdf5"; // emerald-50: the chosen corner of the map
const MUTED = "#a1a1aa"; // zinc-400, drawn see-through: context only, crowded areas read darker
const PLOT = "#fafafa"; // zinc-50: the plot sits on a soft ground with white gridlines
const GRID = "#ffffff";
const DIVIDER = "#a1a1aa";
const STRONG = 70, CHEAP = 20; // same cut-offs as the labels elsewhere in the app
const STEP = 25; // gap-to-fair-value ticks, %
const LIST_SIZE = 5;

type Point = { symbol: string; name: string; gap: number; health: number; unsure: boolean; cap: number };
type ZoneKey = "best" | "strong" | "cheap" | "neither";

// In the same order as the corners of the map: top-left, top-right, bottom-left, bottom-right.
const ZONES: { key: ZoneKey; title: string; hint: string; corner: [number, number] }[] = [
  { key: "strong", title: "Strong, fully valued", hint: "Good business, wait for a better price", corner: [0, 0] },
  { key: "best", title: "Undervalued & strong", hint: "Good business at an attractive price", corner: [1, 0] },
  { key: "neither", title: "Neither", hint: "Weaker business, no discount", corner: [0, 1] },
  { key: "cheap", title: "Undervalued, weaker", hint: "Attractive price, but check why", corner: [1, 1] },
];

function zoneOf(p: Point): ZoneKey {
  if (p.health >= STRONG) return p.gap >= CHEAP ? "best" : "strong";
  return p.gap >= CHEAP ? "cheap" : "neither";
}

/** "Worth 40% more than its price", in words. */
function gapText(gap: number) {
  const n = Math.round(gap);
  if (n === 0) return "Priced at its fair value";
  return `Fair value is ${Math.abs(n)}% ${n > 0 ? "above" : "below"} the price`;
}

/** Rupees in the words people use: 70,000,000,000 -> "Rs 70 billion". */
function money(n: number) {
  if (n >= 1e12) return `Rs ${+(n / 1e12).toFixed(1)} trillion`;
  if (n >= 1e9) return `Rs ${Math.round(n / 1e9)} billion`;
  return `Rs ${Math.round(n / 1e6)} million`;
}

/** For the size key: "Rs 10bn", "Rs 1tn". */
const short = (n: number) => (n >= 1e12 ? `Rs ${n / 1e12}tn` : `Rs ${n / 1e9}bn`);

const signed = (n: number) => `${Math.round(n) > 0 ? "+" : ""}${Math.round(n)}%`;

/** A tiny map with the zone's corner filled in, so each button points at its part of the chart. */
function CornerIcon({ corner, on }: { corner: [number, number]; on: boolean }) {
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 shrink-0" aria-hidden>
      {[0, 1].flatMap((cx) => [0, 1].map((cy) => (
        <rect key={`${cx}${cy}`} x={cx * 7.5} y={cy * 7.5} width={6.5} height={6.5} rx={1.5}
          fill={cx === corner[0] && cy === corner[1] ? (on ? ACCENT : "#71717a") : "#e4e4e7"} />
      )))}
    </svg>
  );
}

/** A value near the given share of the way through a sorted list. */
const quantile = (sorted: number[], f: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))))];

/**
 * One dot per company: across = gap to estimated fair value, up = financial health.
 * The reader picks one of four zones; its companies turn green, get names and are listed below.
 */
export default function ValuationMap({ rows }: { rows: MarketRow[] }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640); // drawn at real size, so text stays readable on phones
  const [zone, setZone] = useState<ZoneKey>("best");
  const [withUnsure, setWithUnsure] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const all: Point[] = rows.flatMap((r) =>
    r.upside_pct == null || r.quality_score == null
      ? []
      : [{ symbol: r.symbol, name: r.name ?? r.symbol, gap: r.upside_pct, health: r.quality_score, unsure: r.valuation_confidence === "Low", cap: r.market_cap ?? 0 }],
  );
  const unsureCount = all.filter((p) => p.unsure).length;
  const points = withUnsure ? all : all.filter((p) => !p.unsure);

  const cheapZone = zone === "best" || zone === "cheap";
  const chosen = points
    .filter((p) => zoneOf(p) === zone)
    .sort((a, b) => (cheapZone ? b.gap - a.gap : b.health - a.health));
  const chosenZone = ZONES.find((z) => z.key === zone)!;

  const narrow = W < 480;
  const H = narrow ? Math.round(Math.min(400, Math.max(300, W * 0.95))) : 400;
  const pad = { l: 30, r: 10, t: 8, b: 44 };

  // The scale fits the companies actually there: the odd far-out one sits at the edge, its true figure in its details.
  const gaps = points.map((p) => p.gap).sort((a, b) => a - b);
  const xMin = gaps.length ? Math.max(-100, Math.min(-STEP, Math.floor(quantile(gaps, 0.02) / STEP) * STEP)) : -100;
  const xMax = gaps.length ? Math.min(200, Math.max(CHEAP + 2 * STEP, Math.ceil(quantile(gaps, 0.98) / STEP) * STEP)) : 100;
  const yMin = Math.max(0, Math.floor((Math.min(STRONG, ...points.map((p) => p.health)) - 6) / 10) * 10);
  const x = (v: number) => pad.l + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((100 - Math.max(yMin, Math.min(100, v))) / (100 - yMin)) * (H - pad.t - pad.b);
  const left = x(xMin), right = x(xMax), top = y(100), bottom = y(yMin), midX = x(CHEAP), midY = y(STRONG);

  // Circle area follows company value, so a company worth four times as much has four times the area.
  const capMax = Math.max(1, ...points.map((p) => p.cap));
  const rMax = narrow ? 12 : 17;
  const scaled = (cap: number) => rMax * Math.sqrt(Math.max(0, cap) / capMax);
  // The chosen group must stay easy to see and tap, however small the company: it never shrinks below 5.
  const radius = (cap: number, on = false) => Math.max(on ? 5 : 2.5, scaled(cap));
  const bySize = (a: Point, b: Point) => b.cap - a.cap; // big first, so small ones stay visible on top
  const sizeKey = [1e10, 1e11, 1e12].filter((c) => c <= capMax * 1.2);

  const xStep = narrow && xMax - xMin > 150 ? 2 * STEP : STEP;
  const xTicks: number[] = [];
  for (let t = Math.ceil(xMin / xStep) * xStep; t <= xMax; t += xStep) if (Math.abs(x(t) - midX) > 30) xTicks.push(t);
  const yTicks = [0, 25, 50, 75, 100].filter((t) => t >= yMin && Math.abs(y(t) - midY) > 20);

  const area = {
    x: cheapZone ? midX : left,
    y: zone === "best" || zone === "strong" ? top : midY,
    width: cheapZone ? right - midX : midX - left,
    height: zone === "best" || zone === "strong" ? midY - top : bottom - midY,
  };

  // Name as many highlighted dots as fit without covering another dot or name.
  type Box = { x1: number; x2: number; y1: number; y2: number };
  const hits = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
  const taken: Box[] = chosen.map((p) => {
    const r = radius(p.cap, true) + 1;
    return { x1: x(p.gap) - r, x2: x(p.gap) + r, y1: y(p.health) - r, y2: y(p.health) + r };
  });
  const labels: { symbol: string; x: number; y: number }[] = [];
  for (const p of [...chosen].sort(bySize).slice(0, narrow ? 6 : 12)) { // the best-known names first
    const w = p.symbol.length * 7, px = x(p.gap), py = y(p.health), r = radius(p.cap, true);
    const spots = [[px + r + 4, py], [px - r - 4 - w, py], [px - w / 2, py - r - 9], [px - w / 2, py + r + 9]];
    for (const [lx, ly] of spots) {
      const b = { x1: lx, x2: lx + w, y1: ly - 6, y2: ly + 6 };
      if (b.x1 < area.x + 2 || b.x2 > area.x + area.width - 2 || b.y1 < Math.max(area.y, top + 20) || b.y2 > Math.min(area.y + area.height, bottom - 20) || taken.some((t) => hits(b, t))) continue;
      taken.push(b);
      labels.push({ symbol: p.symbol, x: lx, y: ly });
      break;
    }
  }

  /** The dot closest to the pointer, so nobody has to aim exactly. Green dots win ties. */
  function nearest(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best: string | null = null, bestDistance = 24;
    for (const p of points) {
      const d = Math.max(0, Math.hypot(x(p.gap) - mx, y(p.health) - my) - radius(p.cap, zoneOf(p) === zone)) + (zoneOf(p) === zone ? 0 : 6);
      if (d < bestDistance) [best, bestDistance] = [p.symbol, d];
    }
    return best;
  }

  const corners = {
    strong: { x: left + 8, y: top + 12, anchor: "start" },
    best: { x: right - 8, y: top + 12, anchor: "end" },
    neither: { x: left + 8, y: bottom - 10, anchor: "start" },
    cheap: { x: right - 8, y: bottom - 10, anchor: "end" },
  } as const;
  const tip = points.find((p) => p.symbol === active);
  const list = showAll ? chosen : chosen.slice(0, LIST_SIZE);

  if (all.length < 5) return <div ref={box}><p className="text-sm text-zinc-500">The map appears once companies have been analysed.</p></div>;

  return (
    <div ref={box}>
      <div role="group" aria-label="Choose a group of companies" className="mb-4 grid grid-cols-2 gap-2">
        {ZONES.map((z) => {
          const on = z.key === zone;
          const count = points.filter((p) => zoneOf(p) === z.key).length;
          return (
            <button
              key={z.key}
              type="button"
              aria-pressed={on}
              onClick={() => { setZone(z.key); setShowAll(false); setActive(null); }}
              className={`cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-colors sm:px-3 ${on ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50"}`}
            >
              <span className="flex items-start gap-2">
                <span className="mt-0.5"><CornerIcon corner={z.corner} on={on} /></span>
                <span className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-zinc-900 sm:text-sm">{z.title}</span>
                <span className={`shrink-0 rounded-full px-1.5 text-xs font-semibold tabular-nums ${on ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-600"}`}>{count}</span>
              </span>
              <span className="mt-0.5 hidden pl-5.5 text-xs text-zinc-600 sm:block">{z.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="mb-1 flex items-center justify-between text-xs text-zinc-500">
        <span>↑ Financial health, out of 100</span>
        <span className="tabular-nums">{points.length} companies</span>
      </div>
      <div className="relative -mx-1 sm:mx-0">
        <svg
          width={W} height={H} role="img" className={`block max-w-full touch-manipulation select-none ${active ? "cursor-pointer" : ""}`}
          aria-label={`Map of ${points.length} companies by financial health and gap to fair value. ${chosen.length} are in the group ${chosenZone.title}, listed below.`}
          onPointerMove={(e) => { if (e.pointerType === "mouse") setActive(nearest(e)); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }}
          onPointerUp={(e) => {
            const symbol = nearest(e);
            // A mouse has already shown the details; on a touch screen the first tap shows them.
            if (symbol && (e.pointerType === "mouse" ? e.button === 0 : symbol === active)) router.push(`/stock/${symbol}`);
            else if (e.pointerType !== "mouse") setActive(symbol);
          }}
        >
          <defs>
            <clipPath id="vm-plot"><rect x={left} y={top} width={right - left} height={bottom - top} rx={10} /></clipPath>
          </defs>
          <g clipPath="url(#vm-plot)">
            <rect x={left} y={top} width={right - left} height={bottom - top} fill={PLOT} />
            <rect {...area} fill={TINT} style={{ transition: "all 250ms ease" }} />
          </g>

          {/* Recessive grid: just enough to read a dot's place. */}
          {yTicks.map((t) => <line key={`gy${t}`} x1={left} x2={right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1.5} />)}
          {xTicks.map((t) => <line key={`gx${t}`} x1={x(t)} x2={x(t)} y1={top} y2={bottom} stroke={GRID} strokeWidth={1.5} />)}
          {yTicks.map((t) => (
            <text key={`ly${t}`} x={left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-400 text-[11px] tabular-nums">{t}</text>
          ))}
          {xTicks.map((t) => (
            <text key={`lx${t}`} x={x(t)} y={bottom + 15} textAnchor={t === xMax ? "end" : t === xMin ? "start" : "middle"} className="fill-zinc-400 text-[11px] tabular-nums">{signed(t)}</text>
          ))}

          {/* The two cut-offs that make the four groups, labelled in their own right. */}
          <line x1={midX} x2={midX} y1={top} y2={bottom} stroke={DIVIDER} strokeDasharray="4 3" />
          <line x1={left} x2={right} y1={midY} y2={midY} stroke={DIVIDER} strokeDasharray="4 3" />
          <text x={midX} y={bottom + 15} textAnchor="middle" className="fill-zinc-700 text-[11px] font-semibold tabular-nums">{signed(CHEAP)}</text>
          <text x={left - 6} y={midY} textAnchor="end" dominantBaseline="middle" className="fill-zinc-700 text-[11px] font-semibold tabular-nums">{STRONG}</text>

          <text x={left} y={H - 6} className="fill-zinc-500 text-xs">← Overvalued</text>
          <text x={(left + right) / 2} y={H - 6} textAnchor="middle" className="hidden fill-zinc-500 text-xs sm:inline">Gap to fair value</text>
          <text x={right} y={H - 6} textAnchor="end" className="fill-zinc-500 text-xs">Undervalued →</text>

          {/* One circle per company, kept in one list so a circle glides rather than jumps when the group changes. */}
          {[...points].sort((a, b) => Number(zoneOf(a) === zone) - Number(zoneOf(b) === zone) || bySize(a, b)).map((p) => {
            const on = zoneOf(p) === zone, hot = p.symbol === active;
            return (
              <circle
                key={p.symbol} cx={x(p.gap)} cy={y(p.health)} r={radius(p.cap, on) + (hot ? 2 : 0)}
                fill={on ? ACCENT : hot ? "#52525b" : MUTED}
                fillOpacity={on ? (hot ? 1 : 0.85) : hot ? 0.9 : 0.22}
                stroke="#fff" strokeWidth={on || hot ? 1.5 : 0.75}
                style={{ transition: "r 250ms ease, fill 250ms ease, fill-opacity 250ms ease" }}
              />
            );
          })}

          {ZONES.filter((z) => !narrow || z.key === zone).map((z) => (
            <text
              key={z.key} x={corners[z.key].x} y={corners[z.key].y} textAnchor={corners[z.key].anchor} dominantBaseline="middle"
              stroke={z.key === zone ? TINT : "#fff"} strokeWidth={4} paintOrder="stroke"
              className={`text-[11px] font-semibold tracking-wide uppercase ${z.key === zone ? "fill-emerald-800" : "fill-zinc-400"}`}
            >
              {z.title}
            </text>
          ))}
          {labels.map((l) => (
            <text key={l.symbol} x={l.x} y={l.y} dominantBaseline="middle" stroke={TINT} strokeWidth={3} paintOrder="stroke" className="fill-zinc-800 text-[11px] font-semibold">
              {l.symbol}
            </text>
          ))}
        </svg>
        {tip && (
          <div
            className="pointer-events-none absolute z-10 w-56 rounded-lg border border-zinc-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur"
            style={{
              left: Math.max(0, Math.min(W - 224, x(tip.gap) - 112)),
              top: y(tip.health) + (y(tip.health) < H / 2 ? 14 : -14),
              transform: y(tip.health) < H / 2 ? undefined : "translateY(-100%)",
            }}
          >
            <div className="font-semibold">{tip.symbol} <span className="font-normal text-zinc-600">{tip.name}</span></div>
            <div className="mt-1">{gapText(tip.gap)}</div>
            <div>Financial health: {Math.round(tip.health)} of 100</div>
            {tip.cap > 0 && <div className="text-zinc-600">Company value: {money(tip.cap)}</div>}
            {tip.unsure && <div className="text-zinc-600">This estimate is less certain</div>}
            <div className="mt-1 hidden text-emerald-700 pointer-coarse:block">Tap again to open</div>
          </div>
        )}
      </div>

      {sizeKey.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
          <span>Size: company value</span>
          {sizeKey.map((c) => {
            const r = Math.max(2.5, scaled(c));
            return (
              <span key={c} className="flex items-center gap-1.5">
                <svg width={r * 2 + 2} height={r * 2 + 2} aria-hidden><circle cx={r + 1} cy={r + 1} r={r} fill={MUTED} fillOpacity={0.3} stroke="#a1a1aa" strokeWidth={0.75} /></svg>
                {short(c)}
              </span>
            );
          })}
        </div>
      )}
      <p className="mt-2 text-xs text-zinc-500">
        +50% means we estimate the share is worth 50% more than its price today. Undervalued is +{CHEAP}% or more; strong is a health
        score of {STRONG} or more. <span className="pointer-coarse:hidden">Click a dot to open the company.</span>
        <span className="hidden pointer-coarse:inline">Tap a dot for details.</span>
      </p>
      {unsureCount > 0 && (
        <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-zinc-700">
          <input type="checkbox" checked={withUnsure} onChange={(e) => { setWithUnsure(e.target.checked); setActive(null); }} className="accent-emerald-600" />
          Also show {unsureCount} companies whose fair value is less certain
        </label>
      )}

      <div className="mt-5 border-t border-zinc-200 pt-4">
        <div className="mb-2">
          <div className="flex flex-wrap items-baseline gap-x-2 font-medium">
            <span className="flex items-center gap-2 self-center"><CornerIcon corner={chosenZone.corner} on />{chosenZone.title}</span>
            <span className="text-sm font-normal text-zinc-500">{cheapZone ? "Most undervalued" : "Strongest"} first</span>
          </div>
          <p className="text-xs text-zinc-600 sm:hidden">{chosenZone.hint}</p>
        </div>
        <table className="w-full table-fixed text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr>
              <th className="pb-1 font-normal">Company</th>
              <th className="w-24 pb-1 text-right font-normal">To fair value</th>
              <th className="w-14 pb-1 text-right font-normal">Health</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.symbol} className={`border-t border-zinc-100 ${p.symbol === active ? "bg-emerald-50/60" : "hover:bg-zinc-50"}`} onMouseEnter={() => setActive(p.symbol)} onMouseLeave={() => setActive(null)}>
                <td className="truncate py-2 pr-2">
                  <Link href={`/stock/${p.symbol}`} className="hover:underline">
                    <span className="font-semibold">{p.symbol}</span> <span className="text-zinc-600">{p.name}</span>
                  </Link>
                </td>
                <td className={`text-right font-medium tabular-nums ${p.gap >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{signed(p.gap)}</td>
                <td className="text-right tabular-nums">
                  <span className={`inline-block min-w-8 rounded px-1.5 py-0.5 text-center text-xs font-medium ${p.health >= STRONG ? "bg-emerald-50 text-emerald-800" : "bg-zinc-100 text-zinc-700"}`}>{Math.round(p.health)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {chosen.length === 0 && <p className="text-sm text-zinc-600">No companies here right now.</p>}
        {chosen.length > LIST_SIZE && (
          <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 cursor-pointer text-sm font-medium text-emerald-700 hover:underline">
            {showAll ? "Show fewer" : `Show all ${chosen.length}`}
          </button>
        )}
      </div>
    </div>
  );
}
