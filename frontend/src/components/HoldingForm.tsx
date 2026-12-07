"use client";

import { useEffect, useState } from "react";
import type { SearchCompany } from "@/lib/api";
import { fmt } from "@/lib/format";
import { searchCompanies, splitName } from "@/lib/search";
import { useAccount } from "./Account";

const FIELD = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 tabular-nums outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20";

/** Add or change shares you own. Without a symbol, it asks which company first. */
export default function HoldingForm({ symbol, price = null, onDone }: { symbol?: string; price?: number | null; onDone: () => void }) {
  const [picked, setPicked] = useState<SearchCompany | null>(null);
  const chosen = symbol ?? picked?.symbol;
  if (!chosen) return <PickCompany onPick={setPicked} />;
  return (
    <>
      {picked && (
        <p className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm">
          <span className="truncate"><b className="font-semibold">{picked.symbol}</b> {splitName(picked.name).name}</span>
          <button type="button" onClick={() => setPicked(null)} className="cursor-pointer text-emerald-700 hover:underline">Change</button>
        </p>
      )}
      <Amounts key={chosen} symbol={chosen} price={picked?.price ?? price} onDone={onDone} />
    </>
  );
}

function PickCompany({ onPick }: { onPick: (c: SearchCompany) => void }) {
  const { me } = useAccount();
  const [list, setList] = useState<SearchCompany[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/search")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((l) => !cancelled && setList(l), () => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const found = list ? (query.trim() ? searchCompanies(list, query) : list).slice(0, 6) : [];
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (query.trim() && found[0]) onPick(found[0]); }}>
      <label className="block text-sm font-medium">Which company?
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or symbol, e.g. Lucky Cement" autoComplete="off" className={`${FIELD} font-normal`} />
      </label>
      <ul className="mt-2 min-h-64">
        {found.map((c) => (
          <li key={c.symbol}>
            <button type="button" onClick={() => onPick(c)} className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-emerald-50">
              <span className="min-w-0 truncate"><b className="font-semibold">{c.symbol}</b> <span className="text-zinc-600">{splitName(c.name).name}</span></span>
              <span className="shrink-0 text-xs text-zinc-500">{me?.holdings[c.symbol] ? "You own this" : c.price != null && `Rs ${fmt(c.price)}`}</span>
            </button>
          </li>
        ))}
        {failed ? <li className="px-3 py-2 text-sm text-rose-600">The company list couldn&apos;t load. Close this and try again.</li> : !list ? <li className="px-3 py-2 text-sm text-zinc-600">Loading companies…</li> : found.length === 0 && <li className="px-3 py-2 text-sm text-zinc-600">No company found.</li>}
      </ul>
    </form>
  );
}

function Amounts({ symbol, price, onDone }: { symbol: string; price: number | null; onDone: () => void }) {
  const { me, saveHolding, removeHolding } = useAccount();
  const mine = me?.holdings[symbol];
  const [shares, setShares] = useState(mine ? String(mine.shares) : "");
  const [cost, setCost] = useState(mine?.cost != null ? String(mine.cost) : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(shares.replaceAll(",", "")), paid = cost.trim() ? Number(cost.replaceAll(",", "")) : null;
    if (!Number.isInteger(n) || n <= 0) return setError("Enter how many shares you own, as a whole number.");
    if (paid !== null && !(paid > 0 && paid < 1e7)) return setError("Enter the price you paid for one share, or leave it empty.");
    setSaving(true);
    const failed = await saveHolding(symbol, n, paid);
    setSaving(false);
    if (failed) setError(failed);
    else onDone();
  }

  return (
    <form onSubmit={save}>
      <label className="block text-sm font-medium">How many shares do you own?
        <input autoFocus inputMode="numeric" value={shares} onChange={(e) => { setShares(e.target.value); setError(null); }} autoComplete="off" className={`${FIELD} font-normal`} />
      </label>
      <label className="mt-4 block text-sm font-medium">Average price you paid per share, in Rs <span className="font-normal text-zinc-500">(optional)</span>
        <input inputMode="decimal" value={cost} onChange={(e) => { setCost(e.target.value); setError(null); }} autoComplete="off" className={`${FIELD} font-normal`} />
      </label>
      <p className="mt-1.5 text-xs text-zinc-500">{price != null && `Today's price is Rs ${fmt(price)}. `}We use what you paid to show your profit or loss.</p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
      <button type="submit" disabled={saving} className="mt-5 w-full cursor-pointer rounded-lg bg-emerald-600 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
      {mine && <button type="button" onClick={async () => { await removeHolding(symbol); onDone(); }} className="mt-3 w-full cursor-pointer text-sm text-zinc-500 hover:text-rose-600 hover:underline">Remove from portfolio</button>}
      <p className="mt-4 text-xs text-zinc-500">Only you can see your portfolio.</p>
    </form>
  );
}
