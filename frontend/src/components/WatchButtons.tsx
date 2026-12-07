"use client";

import { useState } from "react";
import { fmt } from "@/lib/format";
import { useAccount } from "./Account";
import HoldingForm from "./HoldingForm";
import Modal from "./Modal";

export function Star({ on }: { on: boolean }) {
  return <svg aria-hidden viewBox="0 0 24 24" className={`h-4.5 w-4.5 ${on ? "fill-amber-400 stroke-amber-500" : "fill-none stroke-current"}`} strokeWidth="1.8" strokeLinejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z" /></svg>;
}

/** A bare star, for table rows. */
export function StarToggle({ symbol }: { symbol: string }) {
  const { me, toggleWatch } = useAccount();
  const on = me?.watchlist.includes(symbol) ?? false;
  const label = on ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`;
  return <button type="button" onClick={() => toggleWatch(symbol)} aria-pressed={on} aria-label={label} title={label} className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"><Star on={on} /></button>;
}

const BUTTON = "inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50";

/** "Watch" and "Set alert", for a stock's own page. */
export function WatchButtons({ symbol, price, buy, sell }: { symbol: string; price: number | null; buy: number | null; sell: number | null }) {
  const { me, toggleWatch } = useAccount();
  const on = me?.watchlist.includes(symbol) ?? false;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" onClick={() => toggleWatch(symbol)} aria-pressed={on} className={BUTTON}><Star on={on} />{on ? "Watching" : "Watch"}</button>
      <AlertButton symbol={symbol} price={price} buy={buy} sell={sell} />
      <OwnButton symbol={symbol} price={price} />
    </div>
  );
}

function OwnButton({ symbol, price }: { symbol: string; price: number | null }) {
  const { me, signIn } = useAccount();
  const [open, setOpen] = useState(false);
  const mine = me?.holdings[symbol];
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => (me?.user ? setOpen(true) : signIn("Sign in to add shares to your portfolio."))} className={BUTTON}>{mine ? `You own ${mine.shares.toLocaleString("en-PK")}` : "I own this"}</button>
      <Modal open={open && Boolean(me?.user)} onClose={() => setOpen(false)} title={mine ? `Your ${symbol} shares` : `Add ${symbol} to your portfolio`}>
        <HoldingForm symbol={symbol} price={price} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function AlertButton({ symbol, price, buy = null, sell = null }: { symbol: string; price: number | null; buy?: number | null; sell?: number | null }) {
  const { me, signIn } = useAccount();
  const [open, setOpen] = useState(false);
  const waiting = me?.alerts.filter((a) => a.symbol === symbol && !a.triggered_at).length ?? 0;
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => (me?.user ? setOpen(true) : signIn("Sign in and we'll tell you when a share reaches the price you want."))} className={BUTTON}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 0 0 4 0" /></svg>
        Set alert{waiting > 0 && <span className="rounded-full bg-emerald-100 px-1.5 text-xs text-emerald-800">{waiting}</span>}
      </button>
      <Modal open={open && Boolean(me?.user)} onClose={() => setOpen(false)} title={`Price alert for ${symbol}`}>
        <AlertForm symbol={symbol} price={price} buy={buy} sell={sell} />
      </Modal>
    </>
  );
}

function AlertForm({ symbol, price, buy, sell }: { symbol: string; price: number | null; buy: number | null; sell: number | null }) {
  const { me, addAlert, removeAlert } = useAccount();
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const target = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(target) && target > 0;
  const ideas = [
    buy != null && { label: "Our buying price", at: buy },
    sell != null && { label: "Our selling price", at: sell },
    price != null && { label: "5% lower", at: price * 0.95 },
    price != null && { label: "5% higher", at: price * 1.05 },
  ].filter((x) => x !== false);
  const waiting = me!.alerts.filter((a) => a.symbol === symbol && !a.triggered_at);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    const error = await addAlert(symbol, target);
    setSaving(false);
    setMessage(error ? { ok: false, text: error } : { ok: true, text: "Alert saved." });
    if (!error) setValue("");
  }

  return (
    <form onSubmit={save}>
      <p className="text-sm text-zinc-600">{price != null && <>Today&apos;s price is <b className="tabular-nums">Rs {fmt(price)}</b>. </>}Tell me when it reaches:</p>
      <label className="mt-3 flex items-center gap-2 rounded-lg border border-zinc-300 px-3 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
        <span className="text-zinc-500">Rs</span>
        <input type="number" inputMode="decimal" min="0.01" step="any" autoFocus aria-label="Alert price in rupees" value={value} onChange={(e) => { setValue(e.target.value); setMessage(null); }} className="w-full bg-transparent py-2.5 text-lg tabular-nums outline-none" />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        {ideas.map((x) => <button key={x.label} type="button" onClick={() => { setValue(x.at.toFixed(2)); setMessage(null); }} className="cursor-pointer rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-200">{x.label}: <span className="tabular-nums">{fmt(x.at)}</span></button>)}
      </div>
      <p className="mt-3 min-h-5 text-sm" role="status">
        {message ? <span className={message.ok ? "text-emerald-700" : "text-rose-600"}>{message.text}</span>
          : valid && price != null && target !== price && <span className="text-zinc-600">We&apos;ll tell you when {symbol} <b>{target > price ? "rises" : "falls"}</b> to Rs {fmt(target)} ({fmt(Math.abs(target / price - 1) * 100, 1)}% {target > price ? "higher" : "lower"}).</span>}
      </p>
      <button type="submit" disabled={!valid || saving} className="mt-3 w-full cursor-pointer rounded-lg bg-emerald-600 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-default disabled:opacity-50">{saving ? "Saving…" : "Save alert"}</button>
      <p className="mt-3 text-xs text-zinc-500">{me!.email_available && me!.user!.email_alerts ? `You'll see it here and by email at ${me!.user!.email}.` : "You'll see it on the bell at the top of this site."} Prices are checked about every 5 minutes.</p>
      {waiting.length > 0 && (
        <div className="mt-5 border-t border-zinc-100 pt-4">
          <h3 className="text-xs font-medium text-zinc-500">Waiting for</h3>
          <ul className="mt-1">{waiting.map((a) => <li key={a.id} className="flex items-center justify-between py-1 text-sm"><span className="tabular-nums">{a.direction === "above" ? "Rises" : "Falls"} to Rs {fmt(a.target)}</span><button type="button" onClick={() => removeAlert(a.id)} className="cursor-pointer text-xs text-zinc-500 hover:text-rose-600 hover:underline">Remove</button></li>)}</ul>
        </div>
      )}
    </form>
  );
}
