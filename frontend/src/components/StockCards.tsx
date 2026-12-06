import type { Dividends, Earnings, Outlook, Quality, Table, Valuation } from "@/lib/api";
import { changeColor, fmt, gradeColor, pct } from "@/lib/format";
import { HealthRatios, Stat } from "./AnalysisCards";
import { LimitedBadge, ValuationBadge } from "./Badge";
import Explain from "./Explain";

export function Card({ title, children, aside, id }: { title: React.ReactNode; id?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-20 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A horizontal range with a marker, e.g. 52-week low → high with today's price. */
export function RangeBar({ low, high, value, lowLabel, highLabel }: { low: number; high: number; value: number; lowLabel: string; highLabel: string }) {
  const p = Math.max(0, Math.min(100, ((value - low) / (high - low)) * 100));
  return (
    <div>
      <div className="relative h-2 rounded-full bg-gradient-to-r from-emerald-200 via-zinc-200 to-rose-200">
        <div className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded bg-zinc-900" style={{ left: `${p}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-zinc-500 tabular-nums">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

export function ValuationCard({ v, e, d, q, basis }: { v: Valuation; e: Earnings; d: Dividends; q: Quality; basis: Outlook["basis"] }) {
  const cheaper = v.pe != null && v.pe_reference != null ? v.pe / v.pe_reference : null;
  const hasRange = v.fair_low != null && v.fair_high != null && v.price != null;
  // Scale that fits both the price and every method's value.
  const lo = hasRange ? Math.min(v.fair_low!, v.price!) * 0.9 : 0;
  const hi = hasRange ? Math.max(v.fair_high!, v.price!) * 1.1 : 1;
  const at = (x: number) => `${((x - lo) / (hi - lo)) * 100}%`;

  return (
    <Card id="valuation" title="Is This Stock Expensive?" aside={<ValuationBadge label={v.label} />}>
      {cheaper != null && (
        <p className="mb-4 text-sm text-zinc-700">
          Compared with {v.pe_reference_source?.startsWith("sector") ? "similar companies" : "the whole market"}, this stock is {cheaper < 0.9 ? "cheaper" : cheaper > 1.1 ? "more expensive" : "priced about the same"} for the profit it makes.
        </p>
      )}
      <dl className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="P/E now" term="pe" value={fmt(v.pe, 1)} />
        <Stat label="Its usual P/E" term="pe" value={fmt(e.pe_average, 1)} note={e.pe_average != null ? `average of ${e.pe_history.length} year ends` : "needs 3 years of data"} />
        <Stat label={v.pe_reference_source?.startsWith("market") ? "Market P/E" : "Similar companies' P/E"} term="pe" value={fmt(v.pe_reference, 1)} />
        <Stat label="Price to book" term="pb" value={fmt(q.ratios.pb)} note={q.ratios.period ? `book value at ${q.ratios.period}` : undefined} />
        <Stat label="Dividend yield" term="dividendYield" value={d.yield_pct != null ? `${d.last_12m_is_minimum ? "≥ " : ""}${d.yield_pct.toFixed(1)}%` : "—"} />
        <Stat label="Earnings yield" term="earningsYield" value={pct(e.earnings_yield_pct, 1, false)} />
      </dl>
      {v.fair_value != null ? (
        <>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
            <div>
              <div className="text-xs text-zinc-500">Estimated fair value<Explain term="fairValue" /> (middle of the methods below)</div>
              <div className="text-3xl font-semibold tabular-nums">Rs {fmt(v.fair_value)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Price today</div>
              <div className="text-xl tabular-nums">Rs {fmt(v.price)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Gap to fair value</div>
              <div className={`text-xl font-semibold tabular-nums ${changeColor(v.upside_pct)}`}>{pct(v.upside_pct, 0)}</div>
            </div>
          </div>

          {hasRange && (
            <div className="mt-6">
              <div className="relative h-10">
                <div className="absolute top-4 h-2 w-full rounded-full bg-zinc-100" />
                <div
                  className="absolute top-4 h-2 rounded-full bg-emerald-200"
                  style={{ left: at(v.fair_low!), width: `calc(${at(v.fair_high!)} - ${at(v.fair_low!)})` }}
                />
                {v.methods.map((m) => (
                  <div key={m.name} title={`${m.name}: Rs ${fmt(m.value)}`} className="absolute top-3.5 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white bg-emerald-600" style={{ left: at(m.value) }} />
                ))}
                <div className="absolute top-1 h-8 w-0.5 -translate-x-1/2 bg-zinc-900" style={{ left: at(v.price!) }}>
                  <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium">Price</span>
                </div>
              </div>
              <p className="text-xs text-zinc-500">Green band: range of the fair-value estimates below. Black line: today&apos;s price.</p>
            </div>
          )}

          <table className="mt-5 w-full text-sm">
            <tbody className="divide-y divide-zinc-100">
              {v.methods.map((m) => (
                <tr key={m.name}>
                  <td className="py-2 pr-3">
                    <div className="font-medium">{m.name}</div>
                    <div className="text-xs text-zinc-500">{m.explain}</div>
                  </td>
                  <td className="py-2 text-right font-medium tabular-nums">Rs {fmt(m.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {e.pe_target != null && v.base_eps != null && (
            <p className="mt-3 text-xs text-zinc-500">
              P/E target for next year: estimated EPS Rs {fmt(e.projected)} × {v.pe_reference_source} {fmt(v.pe_reference, 1)} = Rs {fmt(e.pe_target)}.
            </p>
          )}
          {v.skipped.length > 0 && (
            <details className="mt-3 text-xs text-zinc-500">
              <summary className="cursor-pointer select-none">Methods we didn&apos;t use</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{v.skipped.map((s) => <li key={s.name}>{s.name}: {s.reason}</li>)}</ul>
            </details>
          )}
          <p className="mt-3 text-xs text-zinc-500">No single method is right for every company, so we show them side by side.</p>
        </>
      ) : (
        <p className="text-sm text-zinc-600">{v.note ?? "Not enough earnings data to estimate a fair value."}</p>
      )}

      {v.confidence && (
        <p className={`mt-4 rounded-md px-3 py-2 text-sm ${v.confidence === "Low" ? "bg-amber-50 text-amber-900" : "bg-zinc-50 text-zinc-700"}`}>
          <span className="font-medium">{v.confidence} confidence.</span> {v.confidence_reason}
        </p>
      )}

      <details className="mt-4 text-xs text-zinc-500">
        <summary className="cursor-pointer select-none">Assumptions</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Trailing 12-month EPS: {fmt(v.ttm_eps)} ({v.ttm_eps_source})</li>
          <li>Growth for the next 5 years: {(v.growth_used * 100).toFixed(1)}% ({v.growth_source})</li>
          <li>Required return: {(v.assumptions.cost_of_equity * 100).toFixed(0)}% a year</li>
          <li>Growth after year 5: {(v.assumptions.terminal_growth * 100).toFixed(0)}% a year</li>
          <li>&ldquo;Earnings DCF&rdquo; uses profit in place of cash flow; &ldquo;Cash flow (DCF)&rdquo; uses actual free cash flow where it is steady enough.</li>
          <li>You can change the required return at the top of this page. A lower one raises fair values.</li>
          {basis.same === false && <li>Earnings come from PSX. Balance sheet and cash flow cover the whole group, whose profit for the year to {basis.year} is {pct(basis.gap_pct, 0)} against the figure PSX shows (likely company-only). We never mix the two in one ratio.</li>}
          <li>Labels: Undervalued when the fair value is 20% or more above the price, Overvalued when 15% or more below.</li>
        </ul>
      </details>
    </Card>
  );
}

const PART_NAMES: Record<string, string> = {
  profitability: "Profitability",
  growth: "Growth",
  stability: "Debt and stability",
  cash_flow: "Cash flow quality",
};

export function QualityCard({ q }: { q: Quality }) {
  const score = q.score ?? 0;
  const circumference = 2 * Math.PI * 42;
  return (
    <Card id="health" title={<>Financial Health<Explain term="health" /></>} aside={q.limited && <LimitedBadge />}>
      <div className="flex items-center gap-5">
        <svg viewBox="0 0 100 100" className="h-24 w-24 shrink-0 -rotate-90" role="img" aria-label={`Financial health ${q.score ?? "unknown"} out of 100`}>
          <circle cx="50" cy="50" r="42" fill="none" stroke="#f4f4f5" strokeWidth="10" />
          <circle
            cx="50" cy="50" r="42" fill="none" strokeWidth="10" strokeLinecap="round"
            stroke={score >= 70 ? "#059669" : score >= 45 ? "#d97706" : "#e11d48"}
            strokeDasharray={`${(score / 100) * circumference} ${circumference}`}
          />
          <text x="50" y="50" textAnchor="middle" dominantBaseline="central" transform="rotate(90 50 50)" className="fill-zinc-900 text-[22px] font-semibold">
            {q.score ?? "—"}
          </text>
        </svg>
        <div>
          <div className={`text-lg font-semibold ${gradeColor(q.score)}`}>{q.grade}</div>
          <p className="text-sm text-zinc-600">Out of 100, judged against what is normal for its type of business.</p>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {Object.entries(q.parts).map(([key, part]) => (
          <div key={key}>
            <div className="flex justify-between text-sm">
              <span className="font-medium">{PART_NAMES[key] ?? key} <span className="text-xs font-normal text-zinc-400">· {part.weight}%</span></span>
              <span className="tabular-nums">{part.score}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
              <div className="h-full rounded-full bg-zinc-800" style={{ width: `${part.score}%` }} />
            </div>
            <div className="mt-0.5 text-xs text-zinc-500">{part.detail}</div>
          </div>
        ))}
      </div>

      {(q.strengths.length > 0 || q.risks.length > 0) && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <ul className="space-y-1 text-sm">
            {q.strengths.map((s) => <li key={s} className="flex gap-2"><span className="text-emerald-600">+</span>{s}</li>)}
          </ul>
          <ul className="space-y-1 text-sm">
            {q.risks.map((s) => <li key={s} className="flex gap-2"><span className="text-rose-600">−</span>{s}</li>)}
          </ul>
        </div>
      )}
      {q.limited && q.score != null && <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900"><b className="font-medium">Limited data.</b> We couldn&apos;t check its debt or cash, so the score can&apos;t go above 69.</p>}
      {q.missing.length > 0 && <p className="mt-4 text-xs text-zinc-500">Not scored, for lack of data: {q.missing.map((m) => PART_NAMES[m].toLowerCase()).join(", ")}. The other parts count for more instead.</p>}
      {q.not_applicable.length > 0 && <p className="mt-4 text-xs text-zinc-500">Debt and cash flow aren&apos;t scored for banks and financial companies: handling other people&apos;s money is their business.</p>}
      <HealthRatios q={q} />
    </Card>
  );
}

/** Bar chart of one metric across periods, oldest on the left. */
export function MetricBars({ title, table, metric, unit, periodSort }: { title: string; table: Table; metric: string; unit?: string; periodSort?: (a: string, b: string) => number }) {
  const row = table[metric];
  if (!row || Object.keys(row).length === 0) return null;
  const entries = Object.entries(row).filter(([, v]) => v != null) as [string, number][];
  entries.sort(([a], [b]) => (periodSort ? periodSort(a, b) : a.localeCompare(b)));
  const max = Math.max(...entries.map(([, v]) => Math.abs(v)), 1);

  return (
    <div>
      <div className="mb-2 text-sm font-medium">{title}</div>
      <div className="flex h-52 items-end gap-2">
        {entries.map(([period, value]) => (
          <div key={period} className="flex flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[11px] tabular-nums text-zinc-600">{shortNum(value)}{unit}</span>
            <div
              className={`w-full max-w-12 rounded-t ${value >= 0 ? "bg-emerald-500" : "bg-rose-500"}`}
              style={{ height: `${Math.max(2, (Math.abs(value) / max) * 150)}px` }}
            />
            <span className="text-[11px] text-zinc-500">{period}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function shortNum(n: number) {
  const a = Math.abs(n);
  // Financial tables are in thousands of rupees.
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}B`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(0)}M`;
  return n.toFixed(2);
}

export const quarterSort = (a: string, b: string) => {
  const k = (s: string) => {
    const m = s.match(/Q(\d)\s+(\d{4})/);
    return m ? Number(m[2]) * 10 + Number(m[1]) : 0;
  };
  return k(a) - k(b);
};
