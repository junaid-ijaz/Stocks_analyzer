import type { StockAnalysis, VerdictLabel } from "@/lib/api";
import { changeColor, fmt, gradeColor, pct } from "@/lib/format";
import type { TermKey } from "@/lib/glossary";
import Explain from "./Explain";

const VERDICT: Record<VerdictLabel, string> = {
  Attractive: "border-emerald-300 bg-emerald-50 text-emerald-800",
  "Potentially Undervalued": "border-emerald-200 bg-emerald-50/60 text-emerald-800",
  "Cheap but Weak": "border-amber-200 bg-amber-50/70 text-amber-900",
  "Fairly Valued": "border-zinc-200 bg-zinc-50 text-zinc-800",
  "Potentially Overvalued": "border-rose-200 bg-rose-50/60 text-rose-800",
  "Avoid / High Risk": "border-rose-300 bg-rose-50 text-rose-800",
  "Insufficient Data": "border-zinc-200 bg-zinc-50 text-zinc-600",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

function Box({ title, term, children }: { title: string; term?: TermKey; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-200 p-3 sm:p-4">
      <div className="text-xs text-zinc-500">{title}{term && <Explain term={term} />}</div>
      {children}
    </div>
  );
}

const Big = ({ children }: { children: React.ReactNode }) => <div className="mt-1 text-xl font-semibold sm:text-2xl tabular-nums">{children}</div>;
const None = ({ children }: { children: React.ReactNode }) => <p className="mt-2 text-sm text-zinc-500">{children}</p>;

/** The 30-second answer at the top of a stock page. */
export default function Overview({ data }: { data: StockAnalysis }) {
  const { company: c, valuation: v, quality: q, dividends: d, outlook: o } = data;
  const t = o.targets;
  const base = t?.scenarios[1];
  const moderate = o.buying.strategies[1];
  const quick: { label: string; term?: TermKey; value: string; color: string; href: string }[] = [
    { label: "Financial health", term: "health", value: q.score != null ? q.limited ? `${q.score}/100 · Limited data` : `${q.grade} (${q.score}/100)` : "Not enough data", color: q.limited ? "text-zinc-700" : gradeColor(q.score), href: "#health" },
    { label: "Dividends", term: "dividendYield", value: d.yield_pct != null ? `Yes, ${d.last_12m_is_minimum ? "at least " : ""}${d.yield_pct.toFixed(1)}% a year` : d.status === "Unknown" ? "Not known" : d.status, color: d.status === "Pays dividends" ? "text-emerald-700" : "text-zinc-700", href: "#dividends" },
    { label: "Risk", term: "risk", value: o.risks.overall ?? "Not enough data", color: o.risks.overall === "High" ? "text-rose-600" : o.risks.overall === "Low" ? "text-emerald-700" : "text-zinc-700", href: "#risks" },
    { label: "Price trend", term: "ma", value: o.technical.trend ?? "Not enough data", color: o.technical.trend === "Positive" ? "text-emerald-700" : o.technical.trend === "Negative" ? "text-rose-600" : "text-zinc-700", href: "#timing" },
  ];

  return (
    <section id="overview" className="scroll-mt-20 space-y-3 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold">Investment Overview</h2>

      <div className={`rounded-xl border p-4 ${VERDICT[o.verdict.label]}`}>
        <div className="text-xl font-semibold">{o.verdict.label}</div>
        <p className="mt-1 text-sm text-zinc-700">{o.verdict.why}</p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-600">
          <span><b className="font-semibold">{o.verdict.confidence} confidence</b><Explain term="confidence" /> {o.verdict.confidence_reason}</span>
          <span title={o.completeness.missing.length ? `Missing: ${o.completeness.missing.join(", ")}` : undefined}>Data available: {o.completeness.have} of {o.completeness.total} checks</span>
          <span>Analysed {when(o.analysed_at)} PKT</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Box title="Current price">
          <Big>Rs {fmt(c.price)}</Big>
          <div className={`text-sm tabular-nums ${changeColor(c.change_pct)}`}>{pct(c.change_pct, 2)} on the day</div>
          <div className="mt-2 text-xs text-zinc-500">Previous close Rs {fmt(o.price_status.previous_close)}</div>
          <div className={`text-xs ${o.price_status.kind === "old" ? "font-medium text-rose-600" : "text-zinc-500"}`}>{o.price_status.text}{c.as_of && ` · ${c.as_of}`}</div>
        </Box>
        <Box title="Estimated fair value" term="fairValue">
          {v.fair_value != null && c.price != null ? (
            <>
              <Big>Rs {fmt(v.fair_value)}</Big>
              <div className={`text-sm tabular-nums ${changeColor(v.upside_pct)}`}>{pct(v.upside_pct, 0)} gap to the price</div>
              <div className="mt-2 text-xs text-zinc-500">
                Rs {fmt(Math.abs(v.fair_value - c.price))} {v.fair_value > c.price ? "above" : "below"} today&apos;s price{{ Undervalued: ", so it looks undervalued", Overvalued: ", so it looks overvalued", "Cheap but weak": ", but its financial health is weak, so we don't call it undervalued", "Check the data": ". That gap is too large to trust; it is more often a data problem than a bargain" }[v.label] ?? ", close enough to call fair"}
              </div>
            </>
          ) : <None>{v.note ?? "Not enough earnings data."}</None>}
        </Box>
        <Box title="12-month target price" term="target">
          {t && base ? (
            <>
              <Big>Rs {fmt(base.price)}</Big>
              <div className={`text-sm tabular-nums ${changeColor(base.total_return_pct)}`}>
                {pct(base.total_return_pct, 0)} {t.dividend ? "including dividends" : "expected change"}
              </div>
              <div className="mt-2 text-xs tabular-nums text-zinc-500">Bearish Rs {fmt(t.scenarios[0].price, 0)} · Bullish Rs {fmt(t.scenarios[2].price, 0)}</div>
            </>
          ) : <None>Needs a fair value first.</None>}
        </Box>
        <Box title="Preferred buying price" term="buying">
          {moderate && o.buying.position ? (
            <>
              <Big>Rs {fmt(moderate.price)}</Big>
              <div className="text-sm text-zinc-600">or less, for a {(moderate.margin * 100).toFixed(0)}% safety cushion</div>
              <div className={`mt-2 text-xs font-medium ${o.buying.position.startsWith("Above") ? "text-zinc-600" : "text-emerald-700"}`}>Today: {o.buying.position.toLowerCase()}</div>
              <a href="#buying" className="text-xs text-zinc-500 underline">Why this price?</a>
            </>
          ) : <None>{o.buying.action === "Avoid" ? <a href="#buying" className="underline">None: avoid for now</a> : "Needs a fair value first."}</None>}
        </Box>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {quick.map((x) => (
          <div key={x.label} className="rounded-xl bg-zinc-50 px-4 py-3">
            <div className="text-xs text-zinc-500">{x.label}{x.term && <Explain term={x.term} />}</div>
            <a href={x.href} className={`text-sm font-semibold hover:underline ${x.color}`}>{x.value}</a>
          </div>
        ))}
      </div>
      <p className="text-xs text-zinc-500">Model estimates to help your own research, not advice or a promise of returns.</p>
    </section>
  );
}
