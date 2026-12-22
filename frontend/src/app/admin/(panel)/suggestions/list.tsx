"use client";

import { useState, useTransition } from "react";
import type { Suggestion } from "@/lib/admin";
import { type ShopCheck, checkSuggestion, suggestionDone } from "../../actions";

const date = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const BUTTON = "cursor-pointer rounded-full border border-line px-4 py-1.5 text-sm transition-colors hover:border-ink disabled:cursor-default disabled:opacity-40";

export default function SuggestionList({ suggestions }: { suggestions: Suggestion[] }) {
  if (!suggestions.length) return <p className="rounded-2xl border border-line bg-surface p-8 text-muted">No suggestions waiting. Nice.</p>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {suggestions.map((s) => <Row key={s.key} s={s} />)}
    </ul>
  );
}

function Row({ s }: { s: Suggestion }) {
  const [pending, start] = useTransition();
  const [check, setCheck] = useState<ShopCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <li className={`py-5 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="font-display text-2xl tracking-tight">{s.name}</div>
          <a href={s.website} target="_blank" rel="noopener noreferrer nofollow" className="text-sm text-muted underline underline-offset-2 hover:text-ink">{s.website}</a>
        </div>
        <div className="text-sm text-muted">
          <span className="font-display text-xl tabular-nums text-ink">{s.times_asked}</span> {s.times_asked === 1 ? "ask" : "asks"}
          <span className="ml-2 text-faint">first {date(s.first_asked)}{s.last_asked !== s.first_asked ? `, last ${date(s.last_asked)}` : ""}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={pending} className={BUTTON} onClick={() => start(async () => { setError(null); setCheck(await checkSuggestion(s.key)); })}>
            Check shop
          </button>
          <button type="button" disabled={pending} className={`${BUTTON} bg-ink text-canvas hover:opacity-90`}
            onClick={() => start(async () => setError((await suggestionDone(s.key)).error ?? null))}>
            Done
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-sale">{error}</p>}
      {check && (
        <div className={`mt-4 rounded-xl border p-4 text-sm ${check.ok ? "border-line bg-sand/50" : "border-sale/30 bg-sale-tint"}`}>
          {check.ok ? (
            <>
              <p><strong>Shopify shop: we can read its prices.</strong> {check.domain}{check.sample?.length ? `, e.g. “${check.sample[0]}”` : ""}{check.prices?.[0] ? ` at Rs ${check.prices[0]}` : ""}.</p>
              <p className="mt-2 text-muted">Add this to <code>BRANDS</code> in <code>backend/app/brands.py</code>, set who it dresses (W, M, K), and deploy the API:</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-surface px-3 py-2 font-mono text-xs">{check.line}</code>
                <button type="button" className={BUTTON} onClick={() => { navigator.clipboard.writeText(check.line ?? ""); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
              </div>
            </>
          ) : <p>{check.error ?? check.reason}</p>}
        </div>
      )}
    </li>
  );
}
