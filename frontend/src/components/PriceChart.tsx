"use client";

import { useEffect, useRef, useState } from "react";
import type { PricePoint } from "@/lib/api";
import { day, price } from "@/lib/format";

const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 64 };
const INK = "#1c1917", SALE = "#a3233a", FAINT = "#a59d93", LINE = "#e7dfd3", GOLD = "#a8875a";

/** Reduced by a believable amount: the rule the sales use (5% to 90% off). */
const isReduced = (p: PricePoint) => !!p.was && p.price <= p.was * 0.95 && p.price >= p.was * 0.1;

/** Round steps for the price axis: 1, 2 or 5 times a power of ten. */
function ticks(max: number, count = 4) {
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/**
 * A product's price over time as steps: each price holds until the next change. Ink while at full
 * price, crimson while reduced, and the shop's own "was" price dashed above it. Hover for each price.
 */
export default function PriceChart({ history, until, regular }: { history: PricePoint[]; until: string; regular?: number | null }) {
  const box = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at its real width, so its text stays readable on a phone instead of shrinking with it.
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current?.parentElement;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  if (!history.length) return null;

  const t0 = new Date(history[0].at).getTime();
  const t1 = Math.max(new Date(until).getTime(), t0 + 86400000); // at least a day wide
  const steps = history.map((p, i) => ({ ...p, from: new Date(p.at).getTime(), to: i + 1 < history.length ? new Date(history[i + 1].at).getTime() : t1 }));
  const yTicks = ticks(Math.max(...history.map((p) => Math.max(p.price, p.was ?? 0)), regular ?? 0) * 1.08);
  const top = yTicks.at(-1)!;

  const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - (v / top) * (H - PAD.top - PAD.bottom);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = box.current!.getBoundingClientRect();
    const t = t0 + (((e.clientX - r.left) / r.width) * W - PAD.left) / (W - PAD.left - PAD.right) * (t1 - t0);
    const i = steps.findIndex((s) => t < s.to);
    setHover(i === -1 ? steps.length - 1 : Math.max(0, i));
  }

  const h = hover == null ? null : steps[hover];
  const hx = h ? x(Math.min(Math.max((h.from + h.to) / 2, t0), t1)) : 0;

  return (
    <figure className="relative">
      <svg ref={box} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-none select-none" role="img"
        aria-label={`Price from ${day(history[0].at)}: ${history.map((p) => price(p.price)).join(", then ")}`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={LINE} strokeWidth={1} />
            <text x={PAD.left - 10} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={FAINT} className="tabular-nums">{v ? price(v) : "0"}</text>
          </g>
        ))}
        <text x={PAD.left} y={H - 8} fontSize={11} fill={FAINT}>{day(history[0].at)}</text>
        <text x={W - PAD.right} y={H - 8} fontSize={11} fill={FAINT} textAnchor="end">{day(new Date(t1).toISOString())}</text>

        {regular != null && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(regular)} y2={y(regular)} stroke={GOLD} strokeWidth={1.5} strokeDasharray="2 4" />
            <text x={PAD.left + 4} y={y(regular) - 6} fontSize={11} fill={GOLD}>usual price {price(regular)}</text>
          </g>
        )}

        {steps.map((s, i) => (
          <g key={s.at}>
            {s.was && isReduced(s) && <line x1={x(s.from)} x2={x(s.to)} y1={y(s.was)} y2={y(s.was)} stroke={FAINT} strokeWidth={1.5} strokeDasharray="5 4" />}
            {/* the rise or drop from the step before */}
            {i > 0 && <line x1={x(s.from)} x2={x(s.from)} y1={y(steps[i - 1].price)} y2={y(s.price)} stroke={INK} strokeWidth={1} strokeOpacity={0.35} />}
            <line x1={x(s.from)} x2={x(s.to)} y1={y(s.price)} y2={y(s.price)} stroke={isReduced(s) ? SALE : INK} strokeWidth={2} strokeLinecap="round" />
          </g>
        ))}
        <circle cx={x(t1)} cy={y(steps.at(-1)!.price)} r={4} fill={isReduced(steps.at(-1)!) ? SALE : INK} stroke="#fff" strokeWidth={2} />

        {h && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={PAD.top} y2={H - PAD.bottom} stroke={INK} strokeOpacity={0.25} strokeWidth={1} />
            <circle cx={hx} cy={y(h.price)} r={4} fill={isReduced(h) ? SALE : INK} stroke="#fff" strokeWidth={2} />
          </g>
        )}
      </svg>

      {h && (
        <div className="pointer-events-none absolute top-0 z-10 w-max max-w-[14rem] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-sm"
          style={{ left: `${(hx / W) * 100}%`, transform: `translateX(${hx > W / 2 ? "calc(-100% - 10px)" : "10px"})` }}>
          <div className="text-faint">{day(h.at)}{h.to < t1 ? ` – ${day(new Date(h.to).toISOString())}` : " – now"}</div>
          <div className="mt-1 tabular-nums">
            <span className={`font-medium ${isReduced(h) ? "text-sale" : "text-ink"}`}>{price(h.price)}</span>
            {h.was && isReduced(h) && <> <s className="text-faint">{price(h.was)}</s> <span className="text-sale">−{Math.round((1 - h.price / h.was) * 100)}%</span></>}
          </div>
        </div>
      )}

      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
        <Key color={INK}>Full price</Key>
        {steps.some(isReduced) && <Key color={SALE}>Reduced</Key>}
        {steps.some(isReduced) && <Key color={FAINT} dashed>Shop&apos;s &ldquo;was&rdquo; price</Key>}
        {regular != null && <Key color={GOLD} dotted>What it usually sold for</Key>}
      </figcaption>
    </figure>
  );
}

function Key({ color, dashed, dotted, children }: { color: string; dashed?: boolean; dotted?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg aria-hidden width="18" height="6"><line x1="1" x2="17" y1="3" y2="3" stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray={dotted ? "1 3" : dashed ? "4 3" : undefined} /></svg>
      {children}
    </span>
  );
}
