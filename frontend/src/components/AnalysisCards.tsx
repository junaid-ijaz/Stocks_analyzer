import type { Earnings, Quality, Risks, Technical } from "@/lib/api";
import { changeColor, fmt, pct } from "@/lib/format";
import type { TermKey } from "@/lib/glossary";
import Explain from "./Explain";
import { Card, MetricBars, quarterSort } from "./StockCards";

export function Stat({ label, term, value, note, color = "" }: { label: string; term?: TermKey; value: string; note?: string; color?: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}{term && <Explain term={term} />}</dt>
      <dd className={`font-semibold tabular-nums ${color}`}>{value}</dd>
      {note && <dd className="text-xs text-zinc-500">{note}</dd>}
    </div>
  );
}

const eps = (n: number | null | undefined) => (n == null ? "—" : `Rs ${fmt(n)}`);

export function EarningsCard({ e, ttmSource }: { e: Earnings; ttmSource: string }) {
  return (
    <Card id="earnings" title={<>Company Earnings<Explain term="eps" /></>}>
      <p className="mb-4 text-sm text-zinc-600">EPS tells you how much profit the company generates for each share.</p>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Last 12 months" term="ttm" value={eps(e.ttm)} note={ttmSource} />
        <Stat label={e.latest ? `Full year FY${e.latest.year}` : "Latest full year"} value={eps(e.latest?.eps)} note="Reported" />
        <Stat label={e.previous ? `Year before, FY${e.previous.year}` : "Year before"} value={eps(e.previous?.eps)} note={e.previous ? "Reported" : undefined} />
        <Stat label="Yearly growth" term="epsGrowth" value={pct(e.growth_pct, 0)} color={changeColor(e.growth_pct)} note={e.growth_pct == null && e.previous ? "Can't be measured from a loss" : undefined} />
        <Stat label="Next 12 months" term="projected" value={eps(e.projected)} note={e.projected != null ? "Our estimate, not reported" : "No reliable estimate"} />
      </dl>
      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <MetricBars title="EPS by year (all PSX publishes)" table={{ EPS: Object.fromEntries(e.annual.map((x) => [`FY${x.year}`, x.eps])) }} metric="EPS" />
        <MetricBars title="EPS by quarter" table={{ EPS: Object.fromEntries(e.quarters.map((x) => [x.label, x.eps])) }} metric="EPS" periodSort={quarterSort} />
      </div>
      {e.restated.length > 0 && (
        <p className="mt-3 text-xs text-zinc-500">FY{e.restated.join(", FY")} EPS is restated for today&apos;s number of shares, because the company has since split its shares or issued new ones.</p>
      )}
    </Card>
  );
}

const LEVEL = { High: "bg-rose-50 text-rose-700", Medium: "bg-amber-50 text-amber-800", Low: "bg-emerald-50 text-emerald-700", Sector: "bg-zinc-100 text-zinc-600" };

export function RiskCard({ risks }: { risks: Risks }) {
  return (
    <Card id="risks" title={<>What Could Go Wrong?<Explain term="risk" /></>} aside={risks.overall && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LEVEL[risks.overall]}`}>{risks.overall} risk</span>}>
      {risks.company_count === 0 && (
        <p className="mb-3 text-sm text-zinc-600">{risks.overall ? "We found no warning signs in the figures available. That doesn't mean there is no risk." : "There isn't enough data to judge this company's risks."}</p>
      )}
      <ul className="space-y-3">
        {risks.items.map((r) => (
          <li key={`${r.level}-${r.title}`} className="flex gap-3 text-sm">
            <span className={`h-fit w-16 shrink-0 rounded-full py-0.5 text-center text-xs font-medium ${LEVEL[r.level]}`}>{r.level}</span>
            <span><b className="font-medium">{r.title}.</b> <span className="text-zinc-600">{r.why}</span></span>
          </li>
        ))}
      </ul>
      {risks.items.some((r) => r.level === "Sector") && <p className="mt-4 text-xs text-zinc-500">&ldquo;Sector&rdquo; risks apply to most companies in this industry and don&apos;t count towards the overall rating.</p>}
    </Card>
  );
}

export function TechnicalCard({ t }: { t: Technical }) {
  const list = (v?: number[]) => (v?.length ? v.map((x) => `Rs ${fmt(x)}`).join(", ") : "None nearby");
  const word = { Up: "Rising", Down: "Falling", Flat: "Sideways" };
  const tone = (s?: "Up" | "Down" | "Flat" | null) => (s === "Up" ? "text-emerald-700" : s === "Down" ? "text-rose-600" : "");
  return (
    <Card id="timing" title="Is it a good time to buy?" aside={t.as_of && <span className="text-xs text-zinc-500">Prices to {t.as_of}</span>}>
      {t.available ? (
        <>
          <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-zinc-700">{t.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Short-term trend" value={t.short_trend ? word[t.short_trend] : "—"} color={tone(t.short_trend)} />
            <Stat label="Long-term trend" value={t.long_trend ? word[t.long_trend] : "—"} color={tone(t.long_trend)} />
            <Stat label="50-day average" term="ma" value={eps(t.sma50)} />
            <Stat label="200-day average" term="ma" value={eps(t.sma200)} />
            <Stat label="RSI (14 days)" term="rsi" value={fmt(t.rsi, 0)} />
            <Stat label="Support" term="support" value={list(t.support)} />
            <Stat label="Resistance" term="support" value={list(t.resistance)} />
            <Stat label="Trading volume" value={pct(t.volume_change_pct, 0)} note="last 20 days vs last 90" />
          </dl>
          <p className="mt-4 text-xs text-zinc-500">Trends help with timing only. They are not buy or sell signals on their own.</p>
        </>
      ) : <p className="text-sm text-zinc-600">{t.reason}</p>}
    </Card>
  );
}

export function PerformanceRow({ t }: { t: Technical }) {
  if (t.performance.every((p) => p.price_pct == null)) return null;
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full min-w-96 text-center text-sm tabular-nums">
        <thead className="text-xs text-zinc-500"><tr><th className="text-left font-normal">Return to date</th>{t.performance.map((p) => <th key={p.period} className="font-normal">{p.period}</th>)}</tr></thead>
        <tbody>
          <tr><td className="py-1 text-left text-zinc-600">Price only</td>{t.performance.map((p) => <td key={p.period} className={changeColor(p.price_pct)}>{pct(p.price_pct, 0)}</td>)}</tr>
          <tr><td className="py-1 text-left text-zinc-600">With dividends<Explain term="totalReturn" /></td>{t.performance.map((p) => <td key={p.period} className={changeColor(p.total_pct)}>{pct(p.total_pct, 0)}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

export function HealthRatios({ q }: { q: Quality }) {
  const k = q.ratios;
  if (!k.period) return <p className="mt-4 text-xs text-zinc-500">No balance sheet or cash-flow statement is available for this company, so debt and cash aren&apos;t scored.</p>;
  const bn = (n: number | null) => (n == null ? "—" : `Rs ${(n / 1e9).toFixed(1)}B`);
  return (
    <>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-zinc-100 pt-4 sm:grid-cols-3">
        <Stat label="Return on equity" term="roe" value={pct(k.roe_pct, 1, false)} />
        {k.applicable ? (
          <>
            <Stat label="Debt to equity" term="debt" value={fmt(k.debt_to_equity)} />
            <Stat label="Interest cover" term="cover" value={k.interest_cover != null ? `${k.interest_cover.toFixed(1)}×` : "—"} />
            <Stat label="Cash from operations" term="cash" value={bn(k.ocf)} />
          </>
        ) : <Stat label="Own capital / assets" value={pct(k.equity_to_assets_pct, 1, false)} />}
      </dl>
      <p className="mt-2 text-xs text-zinc-500">Year to {k.period}, group accounts via Yahoo Finance.</p>
    </>
  );
}
