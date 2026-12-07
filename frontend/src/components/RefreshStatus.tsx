"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { RefreshState } from "@/lib/api";

/** Shows progress while the backend loads every listed company, then reloads the table. */
export default function RefreshStatus({ initial, loaded, total }: { initial: RefreshState; loaded: number; total: number }) {
  const router = useRouter();
  const [state, setState] = useState(initial);

  useEffect(() => {
    if (!state.running) return;
    const id = setInterval(async () => {
      const res = await fetch("/api/refresh");
      if (!res.ok) return;
      const next: RefreshState = await res.json();
      setState(next);
      if (!next.running || next.done % 10 === 0) router.refresh();
    }, 4000);
    return () => clearInterval(id);
  }, [state.running, router]);

  async function start() {
    const res = await fetch("/api/refresh", { method: "POST" });
    if (res.ok) setState((s) => ({ ...s, running: true, done: 0 }));
  }

  if (state.running) {
    const p = state.total ? Math.round((state.done / state.total) * 100) : 0;
    return (
      <div className="flex items-center gap-3 text-sm text-zinc-600">
        <div className="h-1.5 w-40 overflow-hidden rounded-full bg-zinc-200">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${p}%` }} />
        </div>
        {state.phase === "insiders" ? "Reading insider transactions" : state.phase === "dividends" ? "Reading dividend announcements" : state.phase === "financials" ? "Loading company accounts" : "Analysing companies"} {state.done}/{state.total || "…"}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 text-sm text-zinc-500">
      {loaded}/{total} analysed
      <button onClick={start} className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-zinc-700 hover:bg-zinc-50">
        Refresh all
      </button>
    </div>
  );
}
