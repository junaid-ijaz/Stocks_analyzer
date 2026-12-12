"use client";

import { useState, useSyncExternalStore } from "react";
import type { Buying, Targets } from "@/lib/api";
import { changeColor, fmt, pct } from "@/lib/format";
import type { TermKey } from "@/lib/glossary";
import Explain from "./Explain";
import TargetChart from "./charts/TargetChart";
import { Card } from "./StockCards";

const VIEWS = { chart: "Chart", table: "Table" };
type View = keyof typeof VIEWS;
const VIEW_KEY = "target-view";
const VIEW_EVENT = "target-view-change";

// The choice is kept in the browser and used on every stock page; the chart until someone picks the table.
function subscribe(changed: () => void) {
  window.addEventListener(VIEW_EVENT, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(VIEW_EVENT, changed);
    window.removeEventListener("storage", changed);
  };
}
function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "table" ? "table" : "chart";
  } catch {
    return "chart"; // storage blocked
  }
}
function chooseView(v: View) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {}
  window.dispatchEvent(new Event(VIEW_EVENT));
}

export function TargetCard({ targets, symbol, price }: { targets: Targets | null; symbol: string; price: number | null }) {
  const view = useSyncExternalStore(subscribe, savedView, () => "chart" as View);
  const toggle = targets && (
    <div role="group" aria-label="Show as" className="flex rounded-lg bg-zinc-100 p-0.5 text-xs font-medium">
      {(Object.keys(VIEWS) as View[]).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => chooseView(v)} className={`cursor-pointer rounded-md px-3 py-1.5 ${view === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}>{VIEWS[v]}</button>
      ))}
    </div>
  );
  return (
    <Card id="targets" title={<>12-month target price<Explain term="target" /></>} aside={toggle}>
      {targets ? (
        <>
          {view === "chart" ? (
            <>
              <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600" aria-label="Legend">
                <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#257de0]" />Price, last 12 months</li>
                <li className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#059669]" />Bullish</li>
                <li className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#27272a]" />Base case</li>
                <li className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#e11d48]" />Bearish</li>
                <li className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm bg-zinc-400/25" />Likely range</li>
              </ul>
              <TargetChart symbol={symbol} price={price} targets={targets} />
            </>
          ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr><th className="pb-2 font-normal">Scenario</th><th className="pb-2 text-right font-normal">Target</th><th className="pb-2 text-right font-normal">Price change</th><th className="pb-2 text-right font-normal">With dividends</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums">
              {targets.scenarios.map((s) => (
                <tr key={s.name} className={s.name === "Base case" ? "font-semibold" : ""}>
                  <td className="py-2">{s.name}</td>
                  <td className="py-2 text-right">Rs {fmt(s.price)}</td>
                  <td className={`py-2 text-right ${changeColor(s.change_pct)}`}>{pct(s.change_pct, 0)}</td>
                  <td className={`py-2 text-right ${changeColor(s.total_return_pct)}`}>{pct(s.total_return_pct, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
          <p className="mt-3 text-sm text-zinc-600">
            {targets.dividend ? `Dividends assume Rs ${fmt(targets.dividend)} a share, the same as the last 12 months. ` : "No dividend is assumed. "}
            These are model estimates, not guaranteed returns.
          </p>
          <details className="mt-2 text-xs text-zinc-500"><summary className="cursor-pointer">How we worked it out</summary><p className="mt-1">{targets.explain}</p></details>
        </>
      ) : <p className="text-sm text-zinc-600">We can&apos;t set a target without a fair value we trust.</p>}
    </Card>
  );
}

const ACTION: Record<Buying["action"], { label: string; style: string }> = {
  Buy: { label: "Good price to buy", style: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  Almost: { label: "Almost at a good price", style: "border-emerald-200 bg-emerald-50/60 text-emerald-800" },
  Wait: { label: "Wait for a lower price", style: "border-amber-200 bg-amber-50 text-amber-900" },
  Expensive: { label: "Too expensive now", style: "border-rose-200 bg-rose-50/60 text-rose-800" },
  Avoid: { label: "Avoid for now", style: "border-rose-300 bg-rose-50 text-rose-800" },
  "No price": { label: "Not enough data", style: "border-zinc-200 bg-zinc-50 text-zinc-700" },
};

function Price({ label, term, value, note }: { label: string; term: TermKey; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 p-3 sm:p-4">
      <div className="text-xs text-zinc-500">{label}<Explain term={term} /></div>
      <div className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{note}</div>
    </div>
  );
}

function Factors({ title, empty, items, good }: { title: string; empty: string; items: Buying["factors"]; good: boolean }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {items.length === 0 && <p className="text-sm text-zinc-500">{empty}</p>}
      <ul className="space-y-3">
        {items.map((f) => (
          <li key={f.name} className="flex gap-3 text-sm">
            <span className={`h-fit w-12 shrink-0 rounded-full py-0.5 text-center text-xs font-medium tabular-nums ${good ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{f.points > 0 ? "+" : "−"}{Math.abs(f.points)}%</span>
            <span><b className="font-medium">{f.name}.</b> <span className="text-zinc-600">{f.why}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The answer first, then the reasons, then the full calculation for anyone who wants it. */
export function BuyingCard({ buying: b, fairValue, price }: { buying: Buying; fairValue: number | null; price: number | null }) {
  const [own, setOwn] = useState<number | null>(null);
  const margin = own ?? Math.min(60, b.margin);
  const good = b.factors.filter((f) => f.points < 0), bad = b.factors.filter((f) => f.points > 0), neutral = b.factors.filter((f) => f.points === 0);
  const sum = (list: Buying["factors"]) => Math.abs(list.reduce((t, f) => t + f.points, 0));
  const [conservative, moderate, aggressive] = b.strategies;
  const limited = b.raw_margin !== b.margin;
  const a = ACTION[b.action];
  return (
    <Card id="buying" title={<>When to buy and sell<Explain term="buying" /></>}>
      <div className={`rounded-xl border p-4 ${a.style}`}>
        <div className="text-xl font-semibold">{a.label}</div>
        <p className="mt-2 text-sm text-zinc-700"><b className="font-medium">If you don&apos;t own it:</b> {b.if_not_owned} {b.tip}</p>
        <p className="mt-1 text-sm text-zinc-700"><b className="font-medium">If you own it:</b> {b.if_owned}</p>
      </div>

      {b.sell && fairValue != null && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Price label="Buy at or below" term="buying" value={moderate ? `Rs ${fmt(moderate.price)}` : "Don't buy"} note={moderate ? `${b.margin}% below fair value of Rs ${fmt(fairValue)}` : "Serious problems, explained above"} />
          <Price label="Sell around" term="selling" value={b.sell.hold_pct > 0 ? `Rs ${fmt(b.sell.some)} – ${fmt(b.sell.rest)}` : `Rs ${fmt(b.sell.some)}`} note={b.sell.hold_pct > 0 ? `part at fair value, the rest ${b.sell.hold_pct}% above it` : "at fair value"} />
          <Price label="Re-check if it falls to" term="review" value={b.review ? `Rs ${fmt(b.review.price)}` : "—"} note={b.review?.why ?? "Only needed if you buy"} />
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Factors title="Good points: we can pay more" empty="Nothing strong enough to pay more for." items={good} good />
        <Factors title="Bad points: we should pay less" empty="No warning signs found." items={bad} good={false} />
      </div>

      <details className="mt-6 rounded-xl bg-zinc-50 p-4 text-sm">
        <summary className="cursor-pointer font-medium">Show the full calculation</summary>
        <div className="mt-3 space-y-5 text-zinc-700">
          <div>
            <h3 className="font-medium text-zinc-900">1. How big should the safety discount be?</h3>
            <p className="mt-1">We never pay full value, because any estimate can be wrong. We start at {b.base_margin}%, then adjust it for this company.</p>
            <dl className="mt-2 max-w-md space-y-1 tabular-nums">
              <div className="flex justify-between"><dt>Normal discount</dt><dd>{b.base_margin}%</dd></div>
              <div className="flex justify-between"><dt>Good points make it smaller</dt><dd className="text-emerald-700">−{sum(good)}%</dd></div>
              <div className="flex justify-between"><dt>Bad points make it bigger</dt><dd className="text-rose-600">+{sum(bad)}%</dd></div>
              {limited && <div className="flex justify-between"><dt>Kept between {b.margin_min}% and {b.margin_max}%</dt><dd>{b.raw_margin}% → {b.margin}%</dd></div>}
              <div className="flex justify-between border-t border-zinc-200 pt-1 font-semibold"><dt>Discount for this company</dt><dd>{b.margin}%</dd></div>
            </dl>
            {neutral.length > 0 && <p className="mt-2 text-xs text-zinc-500">Checked, but made no difference: {neutral.map((f) => `${f.name.toLowerCase()} (${f.why.replace(/\.$/, "")})`).join("; ")}.</p>}
          </div>
          {moderate && fairValue != null && (
            <div>
              <h3 className="font-medium text-zinc-900">2. What price should I buy at?</h3>
              <p className="mt-1 tabular-nums">Rs {fmt(fairValue)} fair value − {b.margin}% = <b>Rs {fmt(moderate.price)}</b>. <a href="#valuation" className="text-emerald-700 underline">See how we got the fair value</a></p>
              <ul className="mt-1 list-disc space-y-1 pl-5 tabular-nums">
                <li>Very careful: Rs {fmt(conservative.price)} ({(conservative.margin * 100).toFixed(0)}% discount)</li>
                <li>Bold: Rs {fmt(aggressive.price)} ({(aggressive.margin * 100).toFixed(0)}% discount)</li>
              </ul>
              <label className="mt-3 block">
                Try your own discount: <b>{margin}%</b> → buy at <b className="tabular-nums">Rs {fmt(fairValue * (1 - margin / 100))}</b> or less
                <input type="range" min={0} max={60} step={1} value={margin} onChange={(e) => setOwn(Number(e.target.value))} className="mt-2 w-full max-w-md accent-emerald-600" />
              </label>
            </div>
          )}
          {b.sell && (
            <div>
              <h3 className="font-medium text-zinc-900">{moderate ? "3" : "2"}. What price should I sell at?</h3>
              <p className="mt-1 tabular-nums">
                At fair value (Rs {fmt(b.sell.some)}) the bargain is gone, so consider selling part.{" "}
                {b.sell.hold_pct > 0 ? `Good companies deserve more time, so the rest can wait for 35% − ${b.margin}% discount = ${b.sell.hold_pct}% above fair value: Rs ${fmt(b.sell.rest)}.` : "With a discount of 35% or more it is too risky to hold for extra, so sell there."}
              </p>
            </div>
          )}
          <p className="text-xs text-zinc-500">Today&apos;s price is Rs {fmt(price)}. The percentages are our judgement of how much each point matters, not a proven formula. This is a model estimate, not financial advice.</p>
        </div>
      </details>
    </Card>
  );
}
