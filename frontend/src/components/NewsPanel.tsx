"use client";

import { useState } from "react";
import type { NewsItem, NewsSummary } from "@/lib/api";
import { SentimentBadge } from "./Badge";
import { Card } from "./StockCards";

/** Hidden for now; set to true to bring back "Analyse with AI". */
const SHOW_AI_BUTTON: boolean = false;
const IMPACT_DOTS = { high: "●●●", medium: "●●○", low: "●○○" };

export default function NewsPanel({ symbol, initial, summary }: { symbol: string; initial: NewsItem[]; summary: NewsSummary }) {
  const [news, setNews] = useState(initial);
  const [tone, setTone] = useState(summary);
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "unavailable">("idle");
  const [showRoutine, setShowRoutine] = useState(false);
  const usedClaude = news.some((n) => n.source === "claude");

  async function analyse() {
    setStatus("loading");
    try {
      const res = await fetch(`/api/stocks/${symbol}/news?ai=true`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setNews(data.news);
      setTone(data.news_summary);
      setStatus(data.claude ? "idle" : "unavailable");
    } catch {
      setStatus("error");
    }
  }

  const visible = showRoutine ? news : news.filter((n) => n.impact !== "low");

  return (
    <Card
      title="Announcements and likely impact"
      aside={
        <span className={`text-sm font-medium ${tone.tone === "Positive" ? "text-emerald-700" : tone.tone === "Negative" ? "text-rose-700" : "text-zinc-600"}`}>
          Recent tone: {tone.tone}
        </span>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        {SHOW_AI_BUTTON && !usedClaude && (
          <button
            onClick={analyse}
            disabled={status === "loading"}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            {status === "loading" ? "Analysing…" : "Analyse with AI"}
          </button>
        )}
        <label className="flex items-center gap-1.5 text-zinc-600">
          <input type="checkbox" checked={showRoutine} onChange={(e) => setShowRoutine(e.target.checked)} />
          Show routine filings
        </label>
        {status === "unavailable" && <span className="text-amber-700">AI analysis is off: add ANTHROPIC_API_KEY to the backend. Showing keyword analysis.</span>}
        {status === "error" && <span className="text-rose-700">Analysis failed. Try again later.</span>}
      </div>

      <ul className="divide-y divide-zinc-100">
        {visible.map((n, i) => (
          <li key={`${n.url ?? n.title}-${i}`} className="py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>{n.date}</span>
              <span>·</span>
              <span>{n.event_type}</span>
              <SentimentBadge sentiment={n.sentiment} />
              <span title={`${n.impact} impact`} className="tracking-tighter text-zinc-400">{IMPACT_DOTS[n.impact]}</span>
              {n.source === "claude" && <span className="rounded bg-violet-50 px-1.5 text-violet-700">AI</span>}
            </div>
            <div className="mt-1 text-sm font-medium">
              {n.url ? <a href={n.url} target="_blank" rel="noreferrer" className="hover:text-emerald-700 hover:underline">{n.title}</a> : n.title}
            </div>
            <p className="mt-0.5 text-sm text-zinc-600">{n.summary}</p>
          </li>
        ))}
        {visible.length === 0 && <li className="py-6 text-center text-sm text-zinc-500">No market-moving announcements recently.</li>}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">
        Impact is an estimate of how much this kind of news usually matters, not a price prediction. Read the
        filing before acting on it.
      </p>
    </Card>
  );
}
