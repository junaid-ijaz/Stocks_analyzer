"use client";

import { useState } from "react";
import type { Table } from "@/lib/api";

const SERIES = [
  { key: "Gross Profit Margin (%)", label: "Gross margin", color: "#257de0" }, // slot 1
  { key: "Net Profit Margin (%)", label: "Net margin", color: "#f47230" }, // slot 2
];

const W = 520, H = 280, PAD = { l: 36, r: 120, t: 12, b: 24 };

/** Gross and net margin by fiscal year: one axis, two lines, direct labels at the end. */
export default function MarginChart({ ratios }: { ratios: Table }) {
  const [hover, setHover] = useState<number | null>(null);
  const years = [...new Set(SERIES.flatMap((s) => Object.keys(ratios[s.key] ?? {})))].sort();
  const series = SERIES.map((s) => ({
    ...s,
    points: years.map((y) => ratios[s.key]?.[y] ?? null),
  })).filter((s) => s.points.some((p) => p != null));

  if (years.length < 2 || series.length === 0) {
    return <p className="text-sm text-zinc-500">PSX doesn&apos;t publish margin history for this company.</p>;
  }

  const all = series.flatMap((s) => s.points).filter((v): v is number => v != null);
  const lo = Math.min(0, Math.floor(Math.min(...all) / 10) * 10);
  const hi = Math.max(10, Math.ceil(Math.max(...all) / 10) * 10);
  const x = (i: number) => PAD.l + (i / (years.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const ticks = [lo, (lo + hi) / 2, hi];

  // End labels: keep them at least 13px apart so close values don't overlap.
  const ends = series
    .map((s) => {
      const idx = s.points.map((v, i) => (v == null ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
      return { key: s.key, idx, value: s.points[idx]!, y: y(s.points[idx]!) };
    })
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) {
    if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  }
  const labelY = Object.fromEntries(ends.map((e) => [e.key, e]));

  return (
    <div>
      <div className="mb-2 flex gap-4 text-xs text-zinc-600">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gross and net profit margin by year">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e4e4e7" strokeWidth={1} />
            <text x={PAD.l - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-400 text-[10px]">{t}%</text>
          </g>
        ))}
        {years.map((yr, i) => (
          <text key={yr} x={x(i)} y={H - 6} textAnchor="middle" className="fill-zinc-500 text-[10px]">FY{yr}</text>
        ))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="#a1a1aa" strokeWidth={1} />}
        {series.map((s) => {
          const pts = s.points.map((v, i) => (v == null ? null : [x(i), y(v)] as const));
          const d = pts.reduce((acc, p, i) => (p ? `${acc}${acc && pts[i - 1] ? "L" : "M"}${p[0]},${p[1]}` : acc), "");
          const end = labelY[s.key];
          return (
            <g key={s.key}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {pts.map((p, i) => p && (
                <circle key={i} cx={p[0]} cy={p[1]} r={hover === i ? 5 : 4} fill={s.color} stroke="#fff" strokeWidth={2} />
              ))}
              <text x={x(end.idx) + 10} y={end.y} dominantBaseline="middle" className="fill-zinc-700 text-[11px]">
                {s.label} {end.value.toFixed(1)}%
              </text>
            </g>
          );
        })}
        {/* hover targets: one full-height column per year */}
        {years.map((yr, i) => (
          <rect
            key={yr}
            x={x(i) - (W - PAD.l - PAD.r) / (years.length - 1) / 2}
            y={PAD.t}
            width={(W - PAD.l - PAD.r) / (years.length - 1)}
            height={H - PAD.t - PAD.b}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      <div className="h-5 text-xs text-zinc-600">
        {hover != null && (
          <>
            <span className="font-medium">FY{years[hover]}</span>
            {series.map((s) => (
              <span key={s.key} className="ml-3">
                {s.label}: {s.points[hover] != null ? `${s.points[hover]!.toFixed(1)}%` : "—"}
              </span>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
