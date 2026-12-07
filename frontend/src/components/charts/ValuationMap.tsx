"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { MarketRow } from "@/lib/api";

const HIGHLIGHT = "#257de0";
const MUTED = "#d4d4d8"; // zinc-300: context only, never the point of the chart
const X_MIN = -100, X_MAX = 150; // gap to fair value, %; outliers sit at the edge
const STRONG = 70, CHEAP = 20; // same cut-offs as the labels elsewhere in the app
const LIST_SIZE = 5;

type Point = { symbol: string; name: string; gap: number; health: number; unsure: boolean };
type ZoneKey = "best" | "strong" | "cheap" | "neither";

// In the same order as the corners of the map: top-left, top-right, bottom-left, bottom-right.
const ZONES: { key: ZoneKey; title: string; hint: string }[] = [
  { key: "strong", title: "Strong, fully valued", hint: "Good business, wait for a better price" },
  { key: "best", title: "Undervalued & strong", hint: "Good business at an attractive price" },
  { key: "neither", title: "Neither", hint: "Weaker business, no discount" },
  { key: "cheap", title: "Undervalued, weaker", hint: "Attractive price, but check why" },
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

const signed = (n: number) => `${Math.round(n) > 0 ? "+" : ""}${Math.round(n)}%`;

/**
 * One dot per company: across = gap to estimated fair value, up = financial health.
 * The reader picks one of four zones; its companies turn blue, get names and are listed below.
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
      : [{ symbol: r.symbol, name: r.name ?? r.symbol, gap: r.upside_pct, health: r.quality_score, unsure: r.valuation_confidence === "Low" }],
  );
  const unsureCount = all.filter((p) => p.unsure).length;
  const points = withUnsure ? all : all.filter((p) => !p.unsure);

  const cheapZone = zone === "best" || zone === "cheap";
  const chosen = points
    .filter((p) => zoneOf(p) === zone)
    .sort((a, b) => (cheapZone ? b.gap - a.gap : b.health - a.health));
  const chosenZone = ZONES.find((z) => z.key === zone)!;

  const narrow = W < 480;
  const H = narrow ? 340 : 420;
  const pad = { l: 34, r: 14, t: 10, b: 46 };
  const yMin = Math.max(0, Math.floor((Math.min(STRONG, ...points.map((p) => p.health)) - 6) / 10) * 10);
  const x = (v: number) => pad.l + ((Math.max(X_MIN, Math.min(X_MAX, v)) - X_MIN) / (X_MAX - X_MIN)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((100 - v) / (100 - yMin)) * (H - pad.t - pad.b);
  const left = x(X_MIN), right = x(X_MAX), top = y(100), bottom = y(yMin), midX = x(CHEAP), midY = y(STRONG);

  const area = {
    x: cheapZone ? midX : left,
    y: zone === "best" || zone === "strong" ? top : midY,
    width: cheapZone ? right - midX : midX - left,
    height: zone === "best" || zone === "strong" ? midY - top : bottom - midY,
  };

  // Name as many highlighted dots as fit without covering another dot or name.
  type Box = { x1: number; x2: number; y1: number; y2: number };
  const hits = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
  const taken: Box[] = chosen.map((p) => ({ x1: x(p.gap) - 5, x2: x(p.gap) + 5, y1: y(p.health) - 5, y2: y(p.health) + 5 }));
  const labels: { symbol: string; x: number; y: number }[] = [];
  for (const p of chosen) {
    const w = p.symbol.length * 7.5, px = x(p.gap), py = y(p.health);
    const spots = [[px + 8, py], [px - 8 - w, py], [px - w / 2, py - 13], [px - w / 2, py + 13]];
    for (const [lx, ly] of spots) {
      const b = { x1: lx, x2: lx + w, y1: ly - 6, y2: ly + 6 };
      if (b.x1 < area.x || b.x2 > area.x + area.width || b.y1 < Math.max(area.y, top + 18) || b.y2 > Math.min(area.y + area.height, bottom - 18) || taken.some((t) => hits(b, t))) continue;
      taken.push(b);
      labels.push({ symbol: p.symbol, x: lx, y: ly });
      break;
    }
  }

  /** The dot closest to the pointer, so nobody has to aim exactly. Blue dots win ties. */
  function nearest(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best: string | null = null, bestDistance = 24;
    for (const p of points) {
      const d = Math.hypot(x(p.gap) - mx, y(p.health) - my) + (zoneOf(p) === zone ? 0 : 6);
      if (d < bestDistance) [best, bestDistance] = [p.symbol, d];
    }
    return best;
  }

  const corners = {
    strong: { x: left + 8, y: top + 13, anchor: "start" },
    best: { x: right - 8, y: top + 13, anchor: "end" },
    neither: { x: left + 8, y: bottom - 9, anchor: "start" },
    cheap: { x: right - 8, y: bottom - 9, anchor: "end" },
  } as const;
  const tip = points.find((p) => p.symbol === active);
  const list = showAll ? chosen : chosen.slice(0, LIST_SIZE);

  return (
    <div ref={box}>
      {all.length < 5 ? (
        <p className="text-sm text-zinc-500">The map appears once companies have been analysed.</p>
      ) : (
        <>
          <div role="group" aria-label="Choose a group of companies" className="mb-4 grid grid-cols-2 gap-2">
            {ZONES.map((z) => {
              const on = z.key === zone;
              return (
                <button
                  key={z.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => { setZone(z.key); setShowAll(false); setActive(null); }}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-left ${on ? "border-blue-600 bg-blue-50" : "border-zinc-200 hover:bg-zinc-50"}`}
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-medium text-zinc-900">
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: on ? HIGHLIGHT : MUTED }} />
                      {z.title}
                    </span>
                    <span className="tabular-nums">{points.filter((p) => zoneOf(p) === z.key).length}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-600">{z.hint}</span>
                </button>
              );
            })}
          </div>

          <div className="mb-1 text-xs text-zinc-600">↑ Stronger business (health score out of 100)</div>
          <div className="relative">
            <svg
              width={W} height={H} role="img" className={`block max-w-full ${active ? "cursor-pointer" : ""}`}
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
              <rect {...area} fill="#eff6ff" />
              {[0, 25, 50, STRONG, 100].filter((t) => t >= yMin).map((t) => (
                <text key={t} x={pad.l - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-500 text-xs tabular-nums">{t}</text>
              ))}
              <rect x={left} y={top} width={right - left} height={bottom - top} fill="none" stroke="#e4e4e7" />
              <line x1={midX} x2={midX} y1={top} y2={bottom} stroke="#a1a1aa" />
              <line x1={left} x2={right} y1={midY} y2={midY} stroke="#a1a1aa" />
              {[-50, 0, CHEAP, 100].map((t) => (
                (!narrow || t !== 0) && <text key={t} x={x(t)} y={bottom + 17} textAnchor="middle" className="fill-zinc-500 text-xs tabular-nums">{signed(t)}</text>
              ))}
              <text x={left} y={H - 5} className="fill-zinc-600 text-xs">← Overvalued</text>
              <text x={right} y={H - 5} textAnchor="end" className="fill-zinc-600 text-xs">Undervalued →</text>

              {[...points.filter((p) => zoneOf(p) !== zone), ...chosen].map((p) => (
                <circle
                  key={p.symbol} cx={x(p.gap)} cy={y(p.health)}
                  r={p.symbol === active ? 7 : zoneOf(p) === zone ? 5 : 4}
                  fill={zoneOf(p) === zone ? HIGHLIGHT : p.symbol === active ? "#71717a" : MUTED}
                  stroke="#fff" strokeWidth={1.5}
                />
              ))}
              {ZONES.map((z) => (
                <text
                  key={z.key} x={corners[z.key].x} y={corners[z.key].y} textAnchor={corners[z.key].anchor} dominantBaseline="middle"
                  stroke={z.key === zone ? "#eff6ff" : "#fff"} strokeWidth={4} paintOrder="stroke"
                  className={`text-xs font-semibold ${z.key === zone ? "fill-zinc-900" : "fill-zinc-500"}`}
                >
                  {z.title}
                </text>
              ))}
              {labels.map((l) => (
                <text key={l.symbol} x={l.x} y={l.y} dominantBaseline="middle" stroke="#eff6ff" strokeWidth={3} paintOrder="stroke" className="fill-zinc-800 text-[11px] font-medium">
                  {l.symbol}
                </text>
              ))}
            </svg>
            {tip && (
              <div
                className="pointer-events-none absolute z-10 w-56 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg"
                style={{
                  left: Math.max(0, Math.min(W - 224, x(tip.gap) - 112)),
                  top: y(tip.health) + (y(tip.health) < H / 2 ? 14 : -14),
                  transform: y(tip.health) < H / 2 ? undefined : "translateY(-100%)",
                }}
              >
                <div className="font-semibold">{tip.symbol} <span className="font-normal text-zinc-600">{tip.name}</span></div>
                <div className="mt-1">{gapText(tip.gap)}</div>
                <div>Financial health: {Math.round(tip.health)} of 100</div>
                {tip.unsure && <div className="text-zinc-600">This estimate is less certain</div>}
                <div className="mt-1 hidden text-zinc-500 pointer-coarse:block">Tap again to open</div>
              </div>
            )}
          </div>

          <p className="mt-2 text-xs text-zinc-600">
            Example: +50% means we estimate the share is worth 50% more than it costs today.
            Undervalued is +{CHEAP}% or more; strong is a health score of {STRONG} or more.
          </p>
          {unsureCount > 0 && (
            <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-zinc-700">
              <input type="checkbox" checked={withUnsure} onChange={(e) => { setWithUnsure(e.target.checked); setActive(null); }} className="accent-blue-600" />
              Also show {unsureCount} companies whose fair value is less certain
            </label>
          )}

          <div className="mt-5 border-t border-zinc-200 pt-4">
            <table className="w-full table-fixed text-sm">
              <caption className="mb-2 text-left font-medium">
                {chosenZone.title}
                <span className="font-normal text-zinc-600">, {cheapZone ? "most undervalued" : "strongest"} first</span>
              </caption>
              <thead className="text-left text-xs text-zinc-500">
                <tr>
                  <th className="pb-1 font-normal">Company</th>
                  <th className="w-24 pb-1 text-right font-normal">To fair value</th>
                  <th className="w-16 pb-1 text-right font-normal">Health</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.symbol} className="border-t border-zinc-100 hover:bg-zinc-50" onMouseEnter={() => setActive(p.symbol)} onMouseLeave={() => setActive(null)}>
                    <td className="truncate py-2">
                      <Link href={`/stock/${p.symbol}`} className="hover:underline">
                        <span className="font-medium">{p.symbol}</span> <span className="text-zinc-600">{p.name}</span>
                      </Link>
                    </td>
                    <td className="text-right tabular-nums">{signed(p.gap)}</td>
                    <td className="text-right tabular-nums">{Math.round(p.health)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {chosen.length === 0 && <p className="text-sm text-zinc-600">No companies here right now.</p>}
            {chosen.length > LIST_SIZE && (
              <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 cursor-pointer text-sm font-medium text-blue-700 hover:underline">
                {showAll ? "Show fewer" : `Show all ${chosen.length}`}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
