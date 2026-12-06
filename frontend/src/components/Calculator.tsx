"use client";

import { useState } from "react";
import type { Targets } from "@/lib/api";
import { potentialReturn } from "@/lib/calc";
import { changeColor, fmt, pct } from "@/lib/format";
import { Card } from "./StockCards";

const money = (n: number) => `${n < 0 ? "−" : ""}Rs ${fmt(Math.abs(n), 0)}`;

export default function Calculator({ price, targets, dividend }: { price: number | null; targets: Targets | null; dividend: number | null }) {
  const [scenario, setScenario] = useState("Base case");
  const [f, setF] = useState({
    amount: "100000",
    price: price?.toFixed(2) ?? "",
    target: (targets?.scenarios[1].price ?? price)?.toFixed(2) ?? "",
    dividend: (dividend ?? 0).toFixed(2),
    brokeragePct: "0",
    dividendTaxPct: "0",
    gainsTaxPct: "0",
  });
  const field = (key: keyof typeof f, label: string) => (
    <label className="block text-sm">
      <span className="text-xs text-zinc-500">{label}</span>
      <input
        type="number" min={0} step="any" inputMode="decimal" value={f[key]}
        onChange={(e) => {
          setF({ ...f, [key]: e.target.value });
          if (key === "target") setScenario("");
        }}
        className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 tabular-nums"
      />
    </label>
  );
  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const r = potentialReturn({ amount: num(f.amount), price: num(f.price), target: num(f.target), dividend: num(f.dividend), brokeragePct: num(f.brokeragePct), dividendTaxPct: num(f.dividendTaxPct), gainsTaxPct: num(f.gainsTaxPct) });

  return (
    <Card id="calculator" title="What could I earn? (1 year)">
      {targets && (
        <div className="mb-4 flex flex-wrap gap-2">
          {targets.scenarios.map((s) => (
            <button key={s.name} type="button" aria-pressed={scenario === s.name} onClick={() => { setScenario(s.name); setF({ ...f, target: s.price.toFixed(2) }); }} className={`rounded-full px-3 py-1 text-xs ${scenario === s.name ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="grid grid-cols-2 gap-3">
            {field("amount", "Amount to invest (Rs)")}
            {field("price", "Buying price (Rs)")}
            {field("target", "Selling price (Rs)")}
            {field("dividend", "Dividend per share (Rs)")}
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-zinc-600">Add brokerage and tax (optional)</summary>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {field("brokeragePct", "Brokerage %")}
              {field("dividendTaxPct", "Dividend tax %")}
              {field("gainsTaxPct", "Gains tax %")}
            </div>
          </details>
        </div>
        <div className="rounded-xl bg-zinc-50 p-4" aria-live="polite">
          {r ? (
            <dl className="space-y-2 text-sm tabular-nums">
              {([["Shares you can buy", fmt(r.shares, 0)], ["Cost", money(r.cost)], ["Gain or loss on price", money(r.gain)], ["Dividends", money(r.income)]] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt className="text-zinc-600">{k}</dt><dd className="font-medium">{v}</dd></div>
              ))}
              <div className="flex items-baseline justify-between border-t border-zinc-200 pt-2">
                <dt className="font-medium">Total return</dt>
                <dd className={`text-xl font-semibold ${changeColor(r.total)}`}>{money(r.total)} <span className="text-sm">({pct(r.totalPct)})</span></dd>
              </div>
            </dl>
          ) : <p className="text-sm text-zinc-600">Enter an amount that buys at least one share.</p>}
          <p className="mt-3 text-xs text-zinc-500">Hypothetical estimate. Real results will differ, and you can lose money.</p>
        </div>
      </div>
    </Card>
  );
}
