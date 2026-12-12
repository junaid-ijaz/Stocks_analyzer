"use client";

import { useEffect, useRef, useState } from "react";
import type { Targets } from "@/lib/api";
import { fmt, pct } from "@/lib/format";

type Point = { time: string; close: number };
type Scenario = Targets["scenarios"][number];

const H = 280;
const PAD = { top: 16, bottom: 28, left: 8 };
const LABELS_W = 132; // room for the targets' names on the right
const MIN_GAP = 30; // px between target labels, so they never overlap
const DAY = 86_400_000;
// Price is the categorical blue used in the price chart; the targets are polarity: down, middle, up.
const COLORS: Record<string, string> = { Bearish: "#e11d48", "Base case": "#27272a", Bullish: "#059669" };
const PRICE = "#257de0";

/** The last year's price, then where our three 12-month targets would take it. */
export default function TargetChart({ symbol, price, targets }: { symbol: string; price: number | null; targets: Targets }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [past, setPast] = useState<Point[] | null>(null);
  const [hover, setHover] = useState<number | null>(null); // x in px

  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/stocks/${symbol}/history`, { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((h: { candles: Point[] }) => {
        const last = h.candles.at(-1);
        if (!last) return setPast([]);
        const from = new Date(Date.parse(`${last.time}T00:00:00Z`) - 365 * DAY).toISOString().slice(0, 10);
        setPast(h.candles.filter((c) => c.time >= from).map((c) => ({ time: c.time, close: c.close })));
      })
      .catch(() => !abort.signal.aborted && setPast([]));
    return () => abort.abort();
  }, [symbol]);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const now = past?.at(-1);
  const today = now?.close ?? price;
  const ready = past !== null && width > 0 && today;

  // Some companies' older prices aren't available; say so rather than leave the year looking empty.
  const short = past && past.length < 120 ? (past[0]?.time ?? null) : undefined;

  return (
    <>
    <div ref={box} className="relative w-full" style={{ height: H }}>
      {!ready ? (
        <div className="h-full animate-pulse rounded-lg bg-zinc-100" />
      ) : (
        <Plot past={past} today={today} todayDate={now?.time ?? new Date().toISOString().slice(0, 10)} scenarios={targets.scenarios} width={width} hover={hover} setHover={setHover} />
      )}
    </div>
    {ready && short !== undefined && (
      <p className="mt-1 text-xs text-zinc-500">{short ? `We only have prices from ${date(short)}, so the past line is short.` : "We don’t have past prices for this company."}</p>
    )}
    </>
  );
}

function Plot({ past, today, todayDate, scenarios, width, hover, setHover }: {
  past: Point[]; today: number; todayDate: string; scenarios: Scenario[]; width: number; hover: number | null; setHover: (x: number | null) => void;
}) {
  const t0 = Date.parse(`${todayDate}T00:00:00Z`);
  const start = t0 - 365 * DAY; // always a full year, even when we have fewer past prices
  const end = t0 + 365 * DAY;
  const right = width - LABELS_W;
  const x = (t: number) => PAD.left + ((t - start) / (end - start)) * (right - PAD.left);
  const values = [today, ...past.map((p) => p.close), ...scenarios.map((s) => s.price)];
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.08 || hi * 0.05;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const xNow = x(t0), xEnd = x(end), yNow = y(today);

  const line = past.map((p, i) => `${i ? "L" : "M"}${x(Date.parse(`${p.time}T00:00:00Z`)).toFixed(1)},${y(p.close).toFixed(1)}`).join("");
  const bear = scenarios.find((s) => s.name === "Bearish"), bull = scenarios.find((s) => s.name === "Bullish");
  const cone = bear && bull ? `M${xNow},${yNow}L${xEnd},${y(bull.price)}L${xEnd},${y(bear.price)}Z` : "";

  // Labels at their target's height, nudged apart when targets are close.
  const labels = [...scenarios].sort((a, b) => b.price - a.price).map((s) => ({ s, at: y(s.price) }));
  for (let i = 1; i < labels.length; i++) labels[i].at = Math.max(labels[i].at, labels[i - 1].at + MIN_GAP);
  const overflow = labels.length ? labels.at(-1)!.at - (H - PAD.bottom - 8) : 0;
  if (overflow > 0) labels.forEach((l) => (l.at -= overflow));

  const ticks = yTicks(lo, hi);
  const months = monthTicks(start, end, width < 480 ? 6 : 2);

  // What the pointer is over: a past day, or the target year.
  let tip: React.ReactNode = null;
  if (hover !== null) {
    if (hover <= xNow && past.length) {
      const t = start + ((hover - PAD.left) / (right - PAD.left)) * (end - start);
      const near = past.reduce((a, b) => (Math.abs(Date.parse(`${b.time}T00:00:00Z`) - t) < Math.abs(Date.parse(`${a.time}T00:00:00Z`) - t) ? b : a));
      const px = x(Date.parse(`${near.time}T00:00:00Z`));
      tip = (
        <Tip x={px} y={y(near.close)} width={width} color={PRICE}>
          <div className="text-zinc-500">{date(near.time)}</div>
          <div className="font-semibold">Rs {fmt(near.close)}</div>
        </Tip>
      );
    } else {
      tip = (
        <Tip x={Math.min(hover, xEnd)} y={yNow} width={width}>
          <div className="text-zinc-500">Targets by {date(new Date(end).toISOString().slice(0, 10))}</div>
          {[...scenarios].reverse().map((s) => (
            <div key={s.name} className="flex items-center gap-2 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full" style={{ background: COLORS[s.name] }} />
              {s.name}: <b className="font-semibold">Rs {fmt(s.price)}</b> <span className="text-zinc-500">({pct(s.change_pct, 0)})</span>
            </div>
          ))}
        </Tip>
      );
    }
  }

  return (
    <>
      <svg
        width={width} height={H} role="img"
        aria-label={`Price over the last year, and 12-month targets: ${scenarios.map((s) => `${s.name} Rs ${fmt(s.price)}`).join(", ")}`}
        onPointerMove={(e) => setHover(Math.max(PAD.left, Math.min(e.clientX - e.currentTarget.getBoundingClientRect().left, xEnd)))}
        onPointerLeave={() => setHover(null)}
        className="touch-pan-y select-none"
      >
        {ticks.map((v) => <line key={v} x1={PAD.left} x2={xEnd} y1={y(v)} y2={y(v)} stroke="#f4f4f5" />)}
        {months.filter((m) => x(m.t) > 20).map((m) => (
          <text key={m.t} x={x(m.t)} y={H - 8} textAnchor="middle" className="fill-zinc-500 text-[11px]">{m.label}</text>
        ))}
        <rect x={xNow} y={PAD.top} width={xEnd - xNow} height={H - PAD.top - PAD.bottom} fill="#fafafa" />
        <line x1={xNow} x2={xNow} y1={PAD.top} y2={H - PAD.bottom} stroke="#d4d4d8" />
        <text x={xNow + 6} y={PAD.top + 10} className="fill-zinc-500 text-[11px]">Next 12 months</text>
        {ticks.map((v) => <line key={v} x1={xNow} x2={xEnd} y1={y(v)} y2={y(v)} stroke="#ececee" />)}
        {ticks.map((v) => <text key={v} x={PAD.left} y={y(v) - 4} className="fill-zinc-400 text-[10px] tabular-nums">{fmt(v, v >= 100 ? 0 : 2)}</text>)}
        {cone && <path d={cone} fill="#a1a1aa" opacity={0.14} />}
        {scenarios.map((s) => (
          <line key={s.name} x1={xNow} y1={yNow} x2={xEnd} y2={y(s.price)} stroke={COLORS[s.name]} strokeWidth={s.name === "Base case" ? 2 : 1.5} strokeDasharray="5 4" strokeLinecap="round" />
        ))}
        {line && <path d={line} fill="none" stroke={PRICE} strokeWidth={2} strokeLinejoin="round" />}
        <circle cx={xNow} cy={yNow} r={4.5} fill={PRICE} stroke="#fff" strokeWidth={2} />
        {scenarios.map((s) => <circle key={s.name} cx={xEnd} cy={y(s.price)} r={4} fill={COLORS[s.name]} stroke="#fff" strokeWidth={2} />)}
        {labels.map(({ s, at }) => (
          <g key={s.name}>
            <line x1={xEnd + 5} y1={y(s.price)} x2={xEnd + 10} y2={at} stroke="#d4d4d8" />
            <text x={xEnd + 13} y={at - 2} className={`fill-zinc-900 text-[12px] tabular-nums ${s.name === "Base case" ? "font-semibold" : ""}`}>Rs {fmt(s.price, s.price >= 100 ? 0 : 2)}</text>
            <text x={xEnd + 13} y={at + 11} className="fill-zinc-500 text-[10.5px]">{s.name === "Base case" ? "Base" : s.name} · {pct(s.change_pct, 0)}</text>
          </g>
        ))}
        {hover !== null && <line x1={hover} x2={hover} y1={PAD.top} y2={H - PAD.bottom} stroke="#a1a1aa" />}
      </svg>
      {tip}
    </>
  );
}

function Tip({ x, y, width, color, children }: { x: number; y: number; width: number; color?: string; children: React.ReactNode }) {
  const left = x > width / 2;
  return (
    <>
      {color && <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: x, top: y, background: color }} />}
      <div
        className="pointer-events-none absolute top-6 z-10 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg"
        style={left ? { right: width - x + 10 } : { left: x + 10 }}
      >
        {children}
      </div>
    </>
  );
}

function yTicks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

function monthTicks(start: number, end: number, every: number) {
  const out: { t: number; label: string }[] = [];
  const d = new Date(start);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  for (let i = 0; d.getTime() < end; i++, d.setUTCMonth(d.getUTCMonth() + 1)) {
    if (i % every) continue;
    out.push({ t: d.getTime(), label: d.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", ...(d.getUTCMonth() === 0 ? { year: "2-digit" } : {}) }) });
  }
  return out;
}

const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
