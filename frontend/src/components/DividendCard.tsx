"use client";

import { useEffect, useState } from "react";
import type { Dividends } from "@/lib/api";
import { changeColor, fmt, pct } from "@/lib/format";
import Explain from "./Explain";
import { Card } from "./StockCards";

const STATUS_STYLE = {
  "Pays dividends": "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  "No recent dividend": "bg-zinc-100 text-zinc-600 ring-zinc-500/20",
  Unknown: "bg-zinc-50 text-zinc-500 ring-zinc-400/20",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function DividendMonths({ months }: { months: Dividends["months"] }) {
  const usual = months.filter((m) => m.usual).map((m) => MONTHS[m.month - 1]);
  return (
    <div className="mt-4">
      <h3 className="text-sm">
        <b className="font-medium">Dividend months:</b> {usual.length ? `usually ${usual.join(", ")}` : "no regular months"}<Explain term="dividendMonths" />
      </h3>
      <ul className="mt-2 grid grid-cols-6 gap-1 text-center text-xs sm:grid-cols-12">
        {months.map((m) => (
          <li
            key={m.month}
            title={`${MONTHS[m.month - 1]}: dividend in ${m.times} of ${m.chances} years`}
            className={`rounded py-1.5 ${m.usual ? "bg-emerald-600 font-medium text-white" : m.times ? "bg-emerald-100 text-emerald-900" : "bg-zinc-100 text-zinc-400"}`}
          >
            {MONTHS[m.month - 1]}
            <div className="text-[10px] tabular-nums">{m.times ? `${m.times}/${m.chances}` : "–"}</div>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-zinc-500">Dark green: usual month. 4/5 means 4 of the last 5 years. You must own the share before the ex-dividend date; cash usually comes a few weeks later.</p>
    </div>
  );
}

export default function DividendCard({ symbol, initial }: { symbol: string; initial: Dividends }) {
  const [d, setD] = useState(initial);
  const [checking, setChecking] = useState(Boolean(initial.checking));

  // First visit: the backend reads this company's results letters; this call waits for it.
  useEffect(() => {
    if (!initial.checking) return;
    let cancelled = false;
    fetch(`/api/stocks/${symbol}/dividends`)
      .then((r) => (r.ok ? r.json() : null))
      .then((next: Dividends | null) => {
        if (!cancelled && next) setD(next);
      })
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, [symbol, initial.checking]);

  return (
    <Card
      id="dividends"
      title={<>Dividends<Explain term="dividendYield" /></>}
      aside={
        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[d.status]}`}>
          {checking ? "Checking…" : d.status}
        </span>
      }
    >
      {d.dps_last_12m != null ? (
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-xs text-zinc-500">Last 12 months</dt>
            <dd className="font-semibold tabular-nums">{d.last_12m_is_minimum ? "≥ " : ""}Rs {fmt(d.dps_last_12m)}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">Yield</dt>
            <dd className="font-semibold tabular-nums">{d.yield_pct != null ? `${d.last_12m_is_minimum ? "≥ " : ""}${d.yield_pct.toFixed(1)}%` : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">Of earnings paid out<Explain term="payout" /></dt>
            <dd className="font-semibold tabular-nums">{d.payout_ratio_pct != null ? `${d.last_12m_is_minimum ? "≥ " : ""}${d.payout_ratio_pct.toFixed(0)}%` : "—"}</dd>
          </div>
          {d.last_12m_is_minimum && (
            <p className="col-span-3 text-xs text-amber-800">
              Minimum figures: PSX lists filings only back to {d.covers_since}, so dividends paid earlier in the
              last 12 months aren&apos;t counted.
            </p>
          )}
        </dl>
      ) : (
        <p className="text-sm text-zinc-600">
          {checking
            ? "Reading the company's recent results announcements…"
            : d.status === "Pays dividends"
              ? "Recent announcements show dividends being paid, but the amounts couldn't be read from the filings."
              : d.status === "No recent dividend"
                ? "None of the recent results announcements declared a cash dividend."
                : "Not enough information in recent filings to tell."}
        </p>
      )}

      {d.sustainability && (
        <p className={`mt-4 rounded-md px-3 py-2 text-sm ${d.sustainability.level === "Weak" ? "bg-rose-50 text-rose-900" : "bg-zinc-50 text-zinc-700"}`}>
          <b className="font-medium">Can it keep paying? {d.sustainability.level}.</b> {d.sustainability.why}
        </p>
      )}

      {d.months.length > 0 && <DividendMonths months={d.months} />}

      {d.by_year.some((y) => y.amount > 0) && (
        <table className="mt-4 w-full text-sm tabular-nums">
          <caption className="pb-1 text-left text-xs text-zinc-500">Paid per share by calendar year, adjusted for share splits</caption>
          <tbody className="divide-y divide-zinc-100">
            {d.by_year.map((y, i) => {
              const prev = d.by_year[i - 1]?.amount;
              const growth = prev && !y.partial ? (y.amount / prev - 1) * 100 : null;
              return (
                <tr key={y.year}>
                  <td className="py-1">
                    {y.year}{y.partial && <span className="text-xs text-zinc-500"> so far</span>}
                    {y.payments.length > 0 && <div className="text-xs text-zinc-500">{y.payments.map((x) => `${MONTHS[Number(x.date.slice(5, 7)) - 1]} Rs ${fmt(x.amount)}`).join(" · ")}</div>}
                  </td>
                  <td className="whitespace-nowrap py-1 text-right align-top">{y.amount ? `Rs ${fmt(y.amount)}` : "None"}</td>
                  <td className={`w-14 py-1 text-right align-top text-xs ${changeColor(growth)}`}>{growth != null && pct(growth, 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {d.declared.length > 0 && <h3 className="mt-4 text-xs text-zinc-500">Recently declared by the board</h3>}
      {d.declared.length > 0 && (
        <ul className="divide-y divide-zinc-100 text-sm">
          {d.declared.map((x) => (
            <li key={x.url} className="flex items-baseline justify-between gap-3 py-2">
              <span>
                <a href={x.url} target="_blank" rel="noreferrer" className="hover:text-emerald-700 hover:underline">
                  {x.kind ? `${x.kind[0].toUpperCase()}${x.kind.slice(1)} dividend` : "Cash dividend"}
                </a>
                <span className="ml-2 text-xs text-zinc-500">{x.date}</span>
                {x.bonus_percent ? <span className="ml-2 text-xs text-zinc-500">+ {x.bonus_percent}% bonus shares</span> : null}
              </span>
              <span className="font-medium tabular-nums">
                Rs {fmt(x.per_share)}
                {x.percent != null && <span className="ml-1 text-xs font-normal text-zinc-500">({x.percent.toFixed(0)}%)</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {d.declared.length === 0 && d.paid_announcements.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {d.paid_announcements.slice(0, 3).map((a) => (
            <li key={`${a.date}-${a.title}`} className="text-zinc-600">
              <span className="text-xs text-zinc-500">{a.date}</span> · {a.title}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-xs text-zinc-500">
        Declared dividends come from results announcements on PSX; the 12-month total from {d.source}. Future dividends are never guaranteed.
        {d.letters_undecided > 0 && !checking &&
          ` ${d.letters_undecided} of ${d.letters_read} had no readable dividend decision (often scanned images); adding an Anthropic API key lets the AI read those.`}
      </p>
    </Card>
  );
}
