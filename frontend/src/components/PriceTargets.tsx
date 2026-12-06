"use client";

import { useState } from "react";
import type { Buying, Targets } from "@/lib/api";
import { changeColor, fmt, pct } from "@/lib/format";
import Explain from "./Explain";
import { Card } from "./StockCards";

export function TargetCard({ targets }: { targets: Targets | null }) {
  return (
    <Card id="targets" title={<>12-month target price<Explain term="target" /></>}>
      {targets ? (
        <>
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
          <p className="mt-3 text-sm text-zinc-600">
            {targets.dividend ? `Dividends assume Rs ${fmt(targets.dividend)} a share, the same as the last 12 months. ` : "No dividend is assumed. "}
            These are model estimates, not guaranteed returns.
          </p>
          <details className="mt-2 text-xs text-zinc-500"><summary className="cursor-pointer">How we worked it out</summary><p className="mt-1">{targets.explain}</p></details>
        </>
      ) : <p className="text-sm text-zinc-600">We can&apos;t set a target without a fair value.</p>}
    </Card>
  );
}

export function BuyingCard({ buying, fairValue, price }: { buying: Buying | null; fairValue: number | null; price: number | null }) {
  const [margin, setMargin] = useState(25);
  if (!buying || fairValue == null || price == null) {
    return <Card id="buying" title="Ideal buying price"><p className="text-sm text-zinc-600">We can&apos;t set a buying price without a fair value.</p></Card>;
  }
  const marks = buying.strategies.map((s) => s.price);
  const lo = Math.min(price, ...marks) * 0.92, hi = Math.max(price, fairValue) * 1.05;
  const at = (x: number) => `${((x - lo) / (hi - lo)) * 100}%`;
  const inside = !buying.position.startsWith("Above");
  return (
    <Card id="buying" title={<>Ideal buying price<Explain term="buying" /></>} aside={<span className={`rounded-full px-2 py-0.5 text-xs font-medium ${inside ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-700"}`}>{buying.position}</span>}>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-zinc-100 tabular-nums">
          {buying.strategies.map((s) => (
            <tr key={s.name}>
              <td className="py-2">{s.name} <span className="text-xs text-zinc-500">{(s.margin * 100).toFixed(0)}% below fair value</span></td>
              <td className="whitespace-nowrap py-2 text-right font-medium">Rs {fmt(s.price)}</td>
              <td className={`w-28 py-2 text-right text-xs ${price <= s.price ? "text-emerald-700" : "text-zinc-500"}`}>{price <= s.price ? "✓ price is lower" : `${fmt((1 - s.price / price) * 100, 0)}% lower`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="relative mb-6 mt-9 h-2 rounded-full bg-zinc-100" role="img" aria-label={`Price Rs ${fmt(price)}, buying range Rs ${fmt(marks[0])} to Rs ${fmt(marks[2])}, fair value Rs ${fmt(fairValue)}`}>
        <div className="absolute h-2 rounded-full bg-emerald-300" style={{ left: at(marks[0]), width: `calc(${at(marks[2])} - ${at(marks[0])})` }} />
        <div className="absolute -top-1 h-4 w-0.5 bg-emerald-700" style={{ left: at(fairValue) }} />
        <div className="absolute -top-2 h-6 w-1 -translate-x-1/2 rounded bg-zinc-900" style={{ left: at(price) }}>
          <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-medium">Price now</span>
        </div>
      </div>
      <p className="text-xs text-zinc-500">Green band: buying range. Green line: fair value. Black: price now.</p>
      <label className="mt-4 block text-sm">
        Your own safety margin: <b>{margin}%</b> → buy at <b className="tabular-nums">Rs {fmt(fairValue * (1 - margin / 100))}</b> or less
        <input type="range" min={0} max={60} step={5} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="mt-2 w-full accent-emerald-600" />
      </label>
      <p className="mt-2 text-xs text-zinc-500">A price below fair value is not enough on its own. Check financial health and risks too.</p>
    </Card>
  );
}
