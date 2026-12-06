"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import Explain from "./Explain";

const MIN = 10, MAX = 30, DEFAULT = 17; // the API has the same limits and default

/** Each user's own required return. Kept in a cookie, so the server can use it without accounts. */
export default function RequiredReturn({ current }: { current: number }) {
  const router = useRouter();
  const saved = Math.round(current * 1000) / 10;
  const [value, setValue] = useState(saved);
  const [pending, start] = useTransition();

  function save(next: number) {
    setValue(next);
    if (next === saved) return;
    document.cookie = `required_return=${next}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm">
      <span>Yearly return I want<Explain term="requiredReturn" />: <b className="tabular-nums">{value}%</b></span>
      <input
        type="range" min={MIN} max={MAX} step={0.5} value={value} aria-label="Yearly return I want, in percent"
        onChange={(e) => setValue(Number(e.target.value))}
        onPointerUp={(e) => save(Number(e.currentTarget.value))}
        onKeyUp={(e) => save(Number(e.currentTarget.value))}
        onBlur={(e) => save(Number(e.currentTarget.value))}
        className="w-full max-w-60 accent-emerald-600"
      />
      <span className="text-xs text-zinc-500" aria-live="polite">
        {pending ? "Recalculating…" : "Fair values are worked out for this. Higher is stricter."}
      </span>
      {value !== DEFAULT && <button type="button" onClick={() => save(DEFAULT)} className="text-xs text-zinc-600 underline">Reset to {DEFAULT}%</button>}
    </div>
  );
}
