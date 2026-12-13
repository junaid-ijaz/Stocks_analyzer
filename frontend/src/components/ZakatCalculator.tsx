"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SearchCompany } from "@/lib/api";
import { fmt } from "@/lib/format";
import { searchCompanies, splitName } from "@/lib/search";
import { NISAB_TOLA, RATE, calculate, parseAmount, type Intent, type Metal, type ZakatInput } from "@/lib/zakat";
import { useAccount } from "./Account";

/**
 * Zakat calculator. Everything typed stays in this browser (localStorage): nothing is sent to us.
 * Share prices are today's, from our own market data.
 */

type ShareRow = { symbol: string; name: string; shares: string; intent: Intent; pct: string };
type Saved = {
  nisab: Metal;
  goldPrice: string; silverPrice: string;
  cash: string; goldTola: string; silverTola: string;
  other: string; owed: string; business: string; debts: string; deducted: string;
  shares: ShareRow[];
};

const KEY = "zakat-calculator-v1";
const EMPTY: Saved = { nisab: "silver", goldPrice: "", silverPrice: "", cash: "", goldTola: "", silverTola: "", other: "", owed: "", business: "", debts: "", deducted: "", shares: [] };
const MAX_SHARES = 50;

const rs = (n: number) => `Rs ${fmt(n, 0)}`;

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return saved && typeof saved === "object" ? { ...EMPTY, ...saved, shares: Array.isArray(saved.shares) ? saved.shares.slice(0, MAX_SHARES) : [] } : EMPTY;
  } catch {
    return EMPTY;
  }
}

const noSubscribe = () => () => {};

/** Rendered in the browser only, as what was saved lives there. */
export default function ZakatCalculator() {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!mounted) return <div className="h-[40rem] animate-pulse rounded-xl bg-zinc-200/60" />;
  return <Calculator />;
}

function Calculator() {
  const [v, setV] = useState<Saved>(load);
  const [companies, setCompanies] = useState<SearchCompany[] | null>(null);
  const [pricesFailed, setPricesFailed] = useState(false);
  const [typing, setTyping] = useState(false); // a field has focus: on phones the keyboard is up
  const { me } = useAccount();

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(v));
  }, [v]);

  useEffect(() => {
    let live = true;
    fetch("/api/search")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((list: SearchCompany[]) => live && setCompanies(list))
      .catch(() => live && setPricesFailed(true));
    return () => { live = false; };
  }, []);

  const bySymbol = useMemo(() => new Map((companies ?? []).map((c) => [c.symbol, c])), [companies]);
  const set = (change: Partial<Saved>) => setV((old) => ({ ...old, ...change }));
  const setShare = (i: number, change: Partial<ShareRow>) => set({ shares: v.shares.map((s, j) => (j === i ? { ...s, ...change } : s)) });

  const input: ZakatInput = {
    nisab: v.nisab,
    goldPricePerTola: parseAmount(v.goldPrice),
    silverPricePerTola: parseAmount(v.silverPrice),
    cash: parseAmount(v.cash),
    goldTola: parseAmount(v.goldTola),
    silverTola: parseAmount(v.silverTola),
    shares: v.shares.map((s) => ({
      symbol: s.symbol, name: s.name, shares: parseAmount(s.shares),
      price: bySymbol.get(s.symbol)?.price ?? null,
      intent: s.intent, zakatablePct: s.pct.trim() === "" ? null : parseAmount(s.pct),
    })),
    otherInvestments: parseAmount(v.other),
    owedToYou: parseAmount(v.owed),
    businessStock: parseAmount(v.business),
    debts: parseAmount(v.debts),
    alreadyDeducted: parseAmount(v.deducted),
  };
  const r = calculate(input);

  const owned = Object.entries(me?.holdings ?? {}).filter(([symbol]) => !v.shares.some((s) => s.symbol === symbol));
  function addShares(rows: { symbol: string; shares?: number }[]) {
    const fresh = rows
      .filter((row) => !v.shares.some((s) => s.symbol === row.symbol))
      .map((row) => ({ symbol: row.symbol, name: bySymbol.get(row.symbol)?.name ?? row.symbol, shares: row.shares ? String(row.shares) : "", intent: "hold" as Intent, pct: "" }));
    set({ shares: [...v.shares, ...fresh].slice(0, MAX_SHARES) });
  }

  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"
      onFocus={(e) => setTyping(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)}
      onBlur={() => setTyping(false)}
    >
      <div className="space-y-4">
        <Section title="1. Nisab: the minimum for zakat" note="Zakat is due only if your wealth, after debts, is at least the nisab and you have held it for a lunar year. Use today's rates from your local market or jeweller.">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Metal that sets the nisab">
            {(["silver", "gold"] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={v.nisab === m} onClick={() => set({ nisab: m })}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${v.nisab === m ? "border-emerald-600 bg-emerald-50 font-medium text-emerald-800" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"}`}>
                {m === "silver" ? `Silver: ${NISAB_TOLA.silver} tola` : `Gold: ${NISAB_TOLA.gold} tola`}
              </button>
            ))}
          </div>
          <p className="text-xs text-zinc-500">Silver is the usual choice when you own a mix of cash, gold and other wealth, and it means more people pay. If gold is the only thing you own, many scholars use the gold nisab.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Amount label="Silver price, per tola" value={v.silverPrice} onChange={(silverPrice) => set({ silverPrice })} needed={v.nisab === "silver" || parseAmount(v.silverTola) > 0} />
            <Amount label="Gold price, per tola" value={v.goldPrice} onChange={(goldPrice) => set({ goldPrice })} needed={v.nisab === "gold" || parseAmount(v.goldTola) > 0} />
          </div>
        </Section>

        <Section title="2. Cash, gold and silver">
          <div className="grid gap-3 sm:grid-cols-2">
            <Amount label="Cash at home and in bank accounts" value={v.cash} onChange={(cash) => set({ cash })} />
            <Amount label="Money others owe you, that you expect back" value={v.owed} onChange={(owed) => set({ owed })} />
            <Amount label="Gold you own (tola)" unit="tola" value={v.goldTola} onChange={(goldTola) => set({ goldTola })} hint="Jewellery included. 1 tola = 11.664 g." />
            <Amount label="Silver you own (tola)" unit="tola" value={v.silverTola} onChange={(silverTola) => set({ silverTola })} />
          </div>
        </Section>

        <Section title="3. Shares on the PSX" note="Valued at today's price. How much of each counts depends on why you hold it.">
          <details className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
            <summary className="cursor-pointer font-medium">Bought to sell, or held for dividends?</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li><b>Bought to sell</b> at a profit (trading): zakat on the full market value.</li>
              <li><b>Held for dividends</b> (long term): zakat only on your part of the company&apos;s zakatable assets, such as its cash, money owed to it and stock for sale, not its buildings and machines. Enter that as a % of the share price if you know it from the company&apos;s accounts. If you don&apos;t, the full value counts, to be safe.</li>
            </ul>
          </details>
          {v.shares.length > 0 && (
            <ul className="divide-y divide-zinc-100">
              {v.shares.map((s, i) => {
                const result = r.shares[i];
                const price = input.shares[i].price;
                return (
                  <li key={s.symbol} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-start">
                    <div className="min-w-0">
                      <Link href={`/stock/${s.symbol}`} className="font-semibold hover:text-emerald-700">{s.symbol}</Link>
                      <div className="truncate text-xs text-zinc-500">{splitName(s.name).name}</div>
                      <div className="text-xs text-zinc-500 tabular-nums">{price != null ? `Rs ${fmt(price)} a share` : companies ? "No price today" : "Loading price…"}</div>
                    </div>
                    <Amount label="Shares" unit="" value={s.shares} onChange={(shares) => setShare(i, { shares })} compact />
                    <div className="space-y-2">
                      <label className="block text-sm">
                        <span className="text-xs text-zinc-500">Why you hold it</span>
                        <select aria-label={`Why you hold ${s.symbol}`} value={s.intent} onChange={(e) => setShare(i, { intent: e.target.value as Intent })}
                          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white py-2 pl-3 text-sm">
                          <option value="hold">Held for dividends</option>
                          <option value="trade">Bought to sell</option>
                        </select>
                      </label>
                      {s.intent === "hold" && (
                        <Amount label="Zakatable part (% of price)" unit="%" value={s.pct} onChange={(pct) => setShare(i, { pct })} compact placeholder="Not known: 100%" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:pt-6">
                      <div className="text-sm tabular-nums sm:text-right">
                        <div className="font-medium">{result.value != null ? rs(result.counted) : "—"}</div>
                        {result.value != null && result.counted !== result.value && <div className="text-xs text-zinc-500">of {rs(result.value)}</div>}
                      </div>
                      <button type="button" onClick={() => set({ shares: v.shares.filter((_, j) => j !== i) })} className="cursor-pointer text-xs text-zinc-500 hover:text-rose-700">Remove</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {pricesFailed && <p className="text-sm text-rose-700">Today&apos;s share prices couldn&apos;t be loaded. Reload the page to try again.</p>}
          <div className="flex flex-wrap items-start gap-2">
            {companies && v.shares.length < MAX_SHARES && <AddCompany companies={companies} onAdd={(symbol) => addShares([{ symbol }])} />}
            {owned.length > 0 && (
              <button type="button" onClick={() => addShares(owned.map(([symbol, h]) => ({ symbol, shares: h.shares })))}
                className="cursor-pointer rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100">
                Add my portfolio ({owned.length} {owned.length === 1 ? "company" : "companies"})
              </button>
            )}
          </div>
        </Section>

        <Section title="4. Other investments and business">
          <div className="grid gap-3 sm:grid-cols-2">
            <Amount label="Mutual funds, savings certificates, other investments" value={v.other} onChange={(other) => set({ other })} hint="Today's value. Not your home, car or things for personal use." />
            <Amount label="Business stock for sale" value={v.business} onChange={(business) => set({ business })} hint="At what it would sell for today." />
          </div>
        </Section>

        <Section title="5. What you owe, and zakat already paid">
          <div className="grid gap-3 sm:grid-cols-2">
            <Amount label="Debts you must pay now" value={v.debts} onChange={(debts) => set({ debts })} hint="Such as loans or bills due. Not the full future amount of a long loan." />
            <Amount label="Zakat already deducted this year" value={v.deducted} onChange={(deducted) => set({ deducted })} hint="For example, deducted at source by your bank or fund." />
          </div>
        </Section>
      </div>

      <Summary r={r} metal={v.nisab} onReset={() => setV(EMPTY)} />

      {/* Phones: the answer stays in view. Hidden while typing: the keyboard would lift it over the field being typed in. */}
      <a href="#zakat-summary" className={`${typing ? "hidden" : "flex"} fixed inset-x-3 bottom-3 z-10 items-center justify-between rounded-xl bg-emerald-700 px-4 py-3 text-sm text-white shadow-lg lg:hidden`}>
        <span>Zakat to pay</span>
        <b className="tabular-nums">{r.aboveNisab == null ? "Enter nisab rate" : rs(r.toPay)}</b>
      </a>
    </div>
  );
}

function Summary({ r, metal, onReset }: { r: ReturnType<typeof calculate>; metal: Metal; onReset: () => void }) {
  return (
    <aside id="zakat-summary" className="scroll-mt-20 space-y-3 rounded-xl border border-zinc-200 bg-white p-5 lg:sticky lg:top-20" aria-live="polite">
      <h2 className="font-semibold">Your zakat</h2>
      <dl className="space-y-1.5 text-sm">
        {r.parts.filter((p) => p.amount > 0).map((p) => <Row key={p.label} label={p.label} value={rs(p.amount)} />)}
        <Row label="Total zakatable wealth" value={rs(r.assets)} strong />
        {r.debts > 0 && <Row label="Minus debts due now" value={`− ${rs(r.debts)}`} />}
        <Row label="Wealth zakat is due on" value={rs(r.net)} strong />
        <Row label={`Nisab (${NISAB_TOLA[metal]} tola ${metal})`} value={r.nisabValue != null ? rs(r.nisabValue) : "—"} />
      </dl>
      {r.aboveNisab == null ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Enter today&apos;s {metal} price per tola to check the nisab.</p>
      ) : !r.aboveNisab ? (
        <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">Below the nisab: no zakat is due on this wealth.</p>
      ) : (
        <div className="rounded-lg bg-emerald-50 px-4 py-3">
          <div className="text-sm text-emerald-900">Zakat due ({RATE * 100}%)</div>
          <div className="text-3xl font-semibold tabular-nums text-emerald-800">{rs(r.zakat)}</div>
          {r.alreadyDeducted > 0 && <div className="mt-1 text-sm text-emerald-900 tabular-nums">Already deducted {rs(r.alreadyDeducted)}, so <b>{rs(r.toPay)}</b> left to pay</div>}
        </div>
      )}
      {r.shares.some((s) => s.fullValueToBeSafe) && <p className="text-xs text-zinc-500">Dividend holdings without a zakatable % are counted at full value, to be safe.</p>}
      {r.unpriced.length > 0 && <p className="text-xs text-amber-800">No price today for {r.unpriced.join(", ")}: not included.</p>}
      <p className="text-xs text-zinc-500">Saved in this browser only, never sent to us. For your own situation, ask a scholar you trust.</p>
      <button type="button" onClick={() => confirm("Clear everything you've entered?") && onReset()} className="cursor-pointer text-xs text-zinc-500 hover:text-rose-700">Start again</button>
    </aside>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "border-t border-zinc-100 pt-1.5 font-medium" : "text-zinc-600"}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {note && <p className="mt-0.5 text-sm text-zinc-600">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Amount({ label, value, onChange, unit = "Rs", hint, needed, compact, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; unit?: string; hint?: string; needed?: boolean; compact?: boolean; placeholder?: string;
}) {
  const missing = needed && parseAmount(value) === 0;
  return (
    <label className="block text-sm">
      <span className={compact ? "text-xs text-zinc-500" : "text-zinc-700"}>{label}</span>
      <span className={`mt-1 flex items-center rounded-lg border bg-white focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 ${missing ? "border-amber-400" : "border-zinc-300"}`}>
        {unit === "Rs" && <span className="pl-3 text-zinc-500">Rs</span>}
        <input
          type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder ?? "0"}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,\s]/g, ""))}
          className="w-full min-w-0 rounded-lg bg-transparent px-3 py-2 tabular-nums outline-none"
        />
        {unit && unit !== "Rs" && <span className="pr-3 text-zinc-500">{unit}</span>}
      </span>
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

function AddCompany({ companies, onAdd }: { companies: SearchCompany[]; onAdd: (symbol: string) => void }) {
  const [query, setQuery] = useState("");
  const found = query.trim() ? searchCompanies(companies, query).slice(0, 6) : [];
  return (
    <div className="relative w-full max-w-xs">
      <input
        type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Add a company: name or symbol"
        aria-label="Add a company by name or symbol" autoComplete="off"
        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
      />
      {found.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm shadow-lg">
          {found.map((c) => (
            <li key={c.symbol}>
              <button type="button" onClick={() => { onAdd(c.symbol); setQuery(""); }} className="flex w-full cursor-pointer justify-between gap-3 px-3 py-2 text-left hover:bg-zinc-50">
                <span className="min-w-0 truncate"><b className="font-semibold">{c.symbol}</b> <span className="text-zinc-500">{splitName(c.name).name}</span></span>
                {c.price != null && <span className="shrink-0 tabular-nums text-zinc-500">Rs {fmt(c.price)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
