"use client";

import { useId, useState } from "react";
import { CAPS } from "./Sale";

const Chevron = () => (
  <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m6 8 4 4 4-4" /></svg>
);

/**
 * A dropdown filter as a pill: "OFF  50% or more ⌄". The pill shows the choice; the real dropdown
 * lies over it, unseen, so the whole pill opens it and it fits its text, not its longest option.
 * Marked when it is narrowing the list.
 */
export function FilterSelect<T extends string>({ label, value, options, onChange, all }: {
  label: string;
  value: T;
  options: readonly { key: T; label: string }[];
  onChange: (v: T) => void;
  /** The option that means "no filter": the pill looks set when anything else is chosen. */
  all?: T;
}) {
  const on = all !== undefined && value !== all;
  const chosen = options.find((o) => o.key === value)?.label ?? "";
  return (
    <div className={`relative flex min-w-0 items-center gap-2.5 rounded-full border py-2 pl-4 pr-3 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink ${on ? "border-ink bg-sand" : "border-line bg-surface hover:border-ink/40"}`}>
      <span aria-hidden className={`${CAPS} shrink-0 ${on ? "text-ink-soft" : "text-faint"}`}>{label}</span>
      <span aria-hidden className="min-w-0 flex-1 truncate text-sm text-ink lg:max-w-48">{chosen}</span>
      <Chevron />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-full text-base opacity-0 focus-visible:outline-none">
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Search by name, as a pill. 16px text on phones, so focusing it doesn't zoom the page. */
export function FilterSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block min-w-0">
      <span className="sr-only">{placeholder}</span>
      <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 3 3" strokeLinecap="round" />
      </svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className={`w-full rounded-full border bg-surface py-[0.4375rem] pl-9 pr-9 text-base text-ink placeholder:text-faint focus:border-ink/40 lg:w-52 lg:text-sm [&::-webkit-search-cancel-button]:appearance-none ${value ? "border-ink" : "border-line"}`} />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search"
          className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted hover:bg-sand hover:text-ink">
          <svg aria-hidden viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m5.5 5.5 9 9m0-9-9 9" /></svg>
        </button>
      )}
    </label>
  );
}

/**
 * The filter bar: stays under the header as you scroll.
 * Wide screens: the chips and the count on one row, the dropdowns on the next.
 * Phones: the chips, then a "Filters" button that opens the dropdowns, so the bar stays short.
 */
export function FilterBar({ chips, children, summary, active, inPanel, onClear }: {
  chips: React.ReactNode;
  children: React.ReactNode;
  summary: React.ReactNode;
  /** Filters set in all: chips and dropdowns. */
  active: number;
  /** Filters set among the dropdowns: shown on the phone's "Filters" button. */
  inPanel: number;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const clear = active > 0 && (
    <button type="button" onClick={onClear} className={`${CAPS} shrink-0 cursor-pointer whitespace-nowrap text-ink underline decoration-gold underline-offset-4 hover:text-sale`}>
      Clear<span className="hidden lg:inline">{active > 1 ? ` all ${active}` : ""}</span>
    </button>
  );
  return (
    <div className="sticky top-16 z-10 -mx-5 border-b border-line bg-canvas/95 px-5 backdrop-blur-md sm:-mx-8 sm:px-8">
      <div className="flex items-center justify-between gap-4 pt-4 pb-3">
        <div role="group" aria-label="Who are you shopping for?" className="flex flex-wrap gap-2">{chips}</div>
        <div className="hidden items-center gap-5 text-sm lg:flex">
          <p className="whitespace-nowrap text-muted" aria-live="polite">{summary}</p>
          {clear}
        </div>
      </div>
      <div id={panel} className={`${open ? "grid" : "hidden"} grid-cols-1 gap-2 pb-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center lg:pb-4`}>
        {children}
      </div>
      <div className="flex items-center gap-4 border-t border-line/70 py-2.5 text-sm lg:hidden">
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border border-ink px-3.5 py-1 font-medium text-ink">
          <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 6h14M6 10h8M8.5 14h3" /></svg>
          {open ? "Done" : "Filters"}
          {inPanel > 0 && !open && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-xs text-canvas">{inPanel}</span>}
        </button>
        <p className="min-w-0 flex-1 truncate text-muted" aria-live="polite">{summary}</p>
        {clear}
      </div>
    </div>
  );
}

export const DISCOUNTS = [
  { key: "0", label: "Any" },
  { key: "20", label: "20% or more" },
  { key: "30", label: "30% or more" },
  { key: "40", label: "40% or more" },
  { key: "50", label: "50% or more" },
] as const;
export type Discount = (typeof DISCOUNTS)[number]["key"];
