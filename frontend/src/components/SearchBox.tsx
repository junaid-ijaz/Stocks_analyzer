"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { SearchCompany } from "@/lib/api";
import { changeColor, fmt, pct } from "@/lib/format";
import { highlight, searchCompanies, searchSectors, sectorLabel, splitName } from "@/lib/search";

const MAX = 7, RECENT = 5, KEY = "recent-stocks", FRESH_MS = 5 * 60_000;

type Item = { id: string; href: string; company?: SearchCompany; sector?: { sector: string; count: number } };
type Section = { title: string; items: Item[]; clear?: boolean };

const BROWSE_TITLE = "Browse";
const BIG = 100; // "rising" and "falling" look at the largest companies only: tiny ones jump on a handful of trades
const BROWSE = {
  Largest: (l: SearchCompany[]) => l,
  "Rising today": (l: SearchCompany[]) => l.slice(0, BIG).filter((c) => (c.change_pct ?? 0) > 0).sort((a, b) => b.change_pct! - a.change_pct!),
  "Falling today": (l: SearchCompany[]) => l.slice(0, BIG).filter((c) => (c.change_pct ?? 0) < 0).sort((a, b) => a.change_pct! - b.change_pct!),
};
type Browse = keyof typeof BROWSE;

const INDUSTRIES: [string, string][] = [
  ["Banks", "COMMERCIAL BANKS"], ["Cement", "CEMENT"], ["Oil & gas", "OIL & GAS EXPLORATION COMPANIES"], ["Fertilizer", "FERTILIZER"],
  ["Power", "POWER GENERATION & DISTRIBUTION"], ["Technology", "TECHNOLOGY & COMMUNICATION"], ["Cars", "AUTOMOBILE ASSEMBLER"], ["Medicine", "PHARMACEUTICALS"],
];

const readRecent = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
};
const writeRecent = (v: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {} // storage blocked: just don't remember
};

const companyItem = (c: SearchCompany): Item => ({ id: `c-${c.symbol}`, href: `/stock/${c.symbol}`, company: c });

/** Search by company name, symbol or industry, from anywhere on the site. */
export default function SearchBox() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const loadedAt = useRef(0);
  const [list, setList] = useState<SearchCompany[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [browse, setBrowse] = useState<Browse>("Largest");
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);

  async function load() {
    if (Date.now() - loadedAt.current < FRESH_MS) return;
    loadedAt.current = Date.now();
    setFailed(false);
    try {
      const res = await fetch("/api/search");
      if (!res.ok) throw new Error(String(res.status));
      setList(await res.json());
    } catch {
      loadedAt.current = 0; // try again next time
      setFailed(true);
    }
  }

  function show() {
    if (dialog.current?.open) return;
    setQuery("");
    setActive(-1);
    setRecent(readRecent());
    dialog.current?.showModal();
    input.current?.focus();
    load();
  }

  const close = () => dialog.current?.close();

  function chosen(item: Item) {
    if (item.company) writeRecent([item.company.symbol, ...readRecent().filter((s) => s !== item.company!.symbol)].slice(0, RECENT));
    close();
  }

  // "/" or Ctrl/Cmd+K opens search from anywhere.
  const opener = useEffectEvent(show);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        opener();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const typed = query.trim();
  const sections = useMemo<Section[]>(() => {
    if (!list) return [];
    if (!typed) {
      const seen = recent.map((s) => list.find((c) => c.symbol === s)).filter((c) => c !== undefined);
      return [
        { title: "Recent", items: seen.map(companyItem), clear: true },
        { title: BROWSE_TITLE, items: BROWSE[browse](list).slice(0, 6).map((c) => ({ ...companyItem(c), id: `b-${c.symbol}` })) },
      ].filter((s) => s.items.length || s.title === BROWSE_TITLE);
    }
    return [
      { title: "Companies", items: searchCompanies(list, typed).slice(0, MAX).map(companyItem) },
      { title: "Industries", items: searchSectors(list, typed).slice(0, 2).map((s) => ({ id: `s-${s.sector}`, href: `/?sector=${encodeURIComponent(s.sector)}`, sector: s })) },
    ].filter((s) => s.items.length);
  }, [list, typed, recent, browse]);
  const items = sections.flatMap((s) => s.items);
  // While typing, the best match is ready for Enter.
  const current = items.length === 0 ? -1 : typed ? Math.max(0, Math.min(active, items.length - 1)) : Math.min(active, items.length - 1);

  function move(to: number) {
    setActive(to);
    document.getElementById(`search-${to}`)?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length) move(e.key === "ArrowDown" ? (current + 1) % items.length : current <= 0 ? items.length - 1 : current - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = items[current];
      if (item) {
        // Choosing the stock already open goes back to its top.
        if (item.href === window.location.pathname) window.scrollTo({ top: 0, behavior: "instant" });
        router.push(item.href);
        chosen(item);
      } else if (!list && failed && /^[a-z0-9]{1,12}$/i.test(typed)) {
        router.push(`/stock/${typed.toUpperCase()}`); // suggestions unavailable: a symbol still works
        close();
      }
    }
  }

  let n = -1;
  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" aria-keyshortcuts="/ Control+K Meta+K" className="ml-auto flex w-full min-w-0 max-w-sm cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-left text-sm text-zinc-500 hover:border-zinc-400 hover:bg-white focus-visible:outline-2 focus-visible:outline-emerald-600">
        <Glass className="h-4 w-4" />
        <span className="flex-1 truncate">Search stocks</span>
        <kbd aria-hidden className="hidden rounded border border-zinc-300 bg-white px-1.5 font-sans text-xs sm:block">/</kbd>
      </button>

      {/* Full screen on phones, where the keyboard needs the room; centred everywhere else. */}
      <dialog
        ref={dialog}
        aria-label="Search stocks"
        onClick={(e) => e.target === e.currentTarget && close()}
        className="search-dialog m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-white text-zinc-900 shadow-2xl backdrop:bg-zinc-900/50 backdrop:backdrop-blur-sm sm:m-auto sm:h-[min(40rem,85dvh)] sm:w-[min(42rem,calc(100vw-3rem))] sm:rounded-2xl"
      >
        <div role="search" className="flex h-full flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b border-zinc-200 px-4 sm:px-5">
            <Glass className="h-5 w-5 shrink-0 text-zinc-400" />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label="Search companies"
              aria-expanded
              aria-controls="search-results"
              aria-autocomplete="list"
              aria-activedescendant={current >= 0 ? `search-${current}` : undefined}
              autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={60}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(-1); }}
              onKeyDown={onKeyDown}
              placeholder="Name, symbol or industry"
              className="min-w-0 flex-1 bg-transparent py-4 text-lg placeholder:text-zinc-400 focus:outline-none sm:py-5"
            />
            {query && <button type="button" onClick={() => { setQuery(""); setActive(-1); input.current?.focus(); }} className="rounded-md px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100">Clear</button>}
            <button type="button" onClick={close} aria-label="Close search" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-2xl leading-none text-zinc-500 hover:bg-zinc-100">×</button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3 sm:px-3">
            {!typed && (
              <div className="px-2 pt-4">
                <h2 className="mb-2 text-xs font-medium text-zinc-500">Popular industries</h2>
                <div className="flex flex-wrap gap-2">
                  {INDUSTRIES.map(([label, sector]) => (
                    <Link key={sector} href={`/?sector=${encodeURIComponent(sector)}`} prefetch={false} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) close(); }} className="rounded-full border border-zinc-200 px-3 py-1.5 text-sm text-zinc-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-800">{label}</Link>
                  ))}
                </div>
              </div>
            )}
            <div id="search-results" role="listbox" aria-label="Search results">
              {sections.map((s) => (
                <div key={s.title} role="group" aria-label={s.title === BROWSE_TITLE ? browse : s.title}>
                  <div role="presentation" className="flex items-center justify-between px-2 pb-1.5 pt-4 text-xs font-medium text-zinc-500">
                    {s.title === BROWSE_TITLE ? (
                      <span className="flex gap-1 rounded-lg bg-zinc-100 p-1">
                        {(Object.keys(BROWSE) as Browse[]).map((b) => (
                          <button key={b} type="button" aria-pressed={b === browse} onClick={() => { setBrowse(b); setActive(-1); }} className={`rounded-md px-3 py-1 ${b === browse ? "bg-white text-zinc-900 shadow-sm" : "hover:text-zinc-900"}`}>{b}</button>
                        ))}
                      </span>
                    ) : s.title}
                    {s.clear && <button type="button" onClick={() => { writeRecent([]); setRecent([]); }} className="font-normal hover:text-zinc-900 hover:underline">Clear</button>}
                  </div>
                  {s.title === BROWSE_TITLE && s.items.length === 0 && <p className="px-2 py-3 text-sm text-zinc-500">None right now.</p>}
                  {s.items.map((item) => {
                    const i = ++n;
                    return (
                      <Link
                        key={item.id} id={`search-${i}`} href={item.href} role="option" aria-selected={i === current} tabIndex={-1} prefetch={false} draggable={false}
                        onMouseMove={() => i !== current && setActive(i)}
                        onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) chosen(item); }}
                        className={`flex items-center gap-3 rounded-xl px-2 py-2.5 sm:px-3 ${i === current ? "bg-emerald-50" : ""}`}
                      >
                        {item.company ? <CompanyRow c={item.company} query={typed} /> : item.sector && (
                          <>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{sectorLabel(item.sector.sector)}</span>
                            <span className="shrink-0 text-xs text-zinc-500">See {item.sector.count} {item.sector.count === 1 ? "company" : "companies"} →</span>
                          </>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
            {!list && <p className="px-2 pt-4 text-sm text-zinc-600">{failed ? <>Suggestions aren&apos;t available right now. Type an exact symbol and press Enter, or <button type="button" onClick={load} className="text-emerald-700 underline">try again</button>.</> : "Loading companies…"}</p>}
            {list && typed && items.length === 0 && (
              <div className="px-4 py-16 text-center">
                <p className="font-medium">Nothing found for “{typed}”</p>
                <p className="mt-1 text-sm text-zinc-500">Try part of the name (Lucky), a symbol (MEBL) or an industry (cement).</p>
              </div>
            )}
          </div>

          <div aria-hidden className="hidden shrink-0 gap-5 border-t border-zinc-200 bg-zinc-50 px-5 py-2.5 text-xs text-zinc-500 sm:flex">
            {[["↑ ↓", "move"], ["Enter", "open"], ["Esc", "close"]].map(([k, what]) => <span key={k}><kbd className="mr-1.5 rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-sans">{k}</kbd>{what}</span>)}
          </div>
        </div>
        <span role="status" className="sr-only">{list && typed ? `${items.length} ${items.length === 1 ? "result" : "results"}` : ""}</span>
      </dialog>
    </>
  );
}

function Glass({ className }: { className: string }) {
  return <svg aria-hidden viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" /></svg>;
}

function Marked({ text, query }: { text: string; query: string }) {
  return highlight(text, query).map((p, i) => (p.hit ? <mark key={i} className="bg-transparent font-semibold text-emerald-700">{p.text}</mark> : <span key={i}>{p.text}</span>));
}

function CompanyRow({ c, query }: { c: SearchCompany; query: string }) {
  const { name, warning } = splitName(c.name);
  return (
    <>
      <span className="w-18 shrink-0 truncate rounded-lg bg-zinc-100 px-1 py-2 text-center text-xs font-semibold sm:w-20"><Marked text={c.symbol} query={query} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm"><Marked text={name} query={query} /></span>
        <span className="block truncate text-xs text-zinc-500">{warning && <span className="mr-1.5 font-medium text-amber-700">{warning}</span>}{c.sector && sectorLabel(c.sector)}</span>
      </span>
      <span className="shrink-0 text-right tabular-nums">
        <span className="block text-sm">{c.price != null ? `Rs ${fmt(c.price)}` : "—"}</span>
        <span className={`block text-xs ${changeColor(c.change_pct)}`}>{pct(c.change_pct, 2)}</span>
      </span>
    </>
  );
}
