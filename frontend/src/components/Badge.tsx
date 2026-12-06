import { labelStyle } from "@/lib/format";

export function ValuationBadge({ label }: { label?: string }) {
  if (!label) return <span className="text-xs text-zinc-400">Loading…</span>;
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${labelStyle[label] ?? labelStyle["Not enough data"]}`}>
      {label}
    </span>
  );
}

const tone = {
  positive: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  negative: "bg-rose-50 text-rose-700 ring-rose-600/20",
  neutral: "bg-zinc-100 text-zinc-600 ring-zinc-500/20",
};

export function SentimentBadge({ sentiment }: { sentiment: keyof typeof tone }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${tone[sentiment]}`}>
      {sentiment}
    </span>
  );
}

/** Small mark next to a symbol for KMI All Share Index members. */
export function ShariahMark() {
  return (
    <span title="Shariah compliant (in PSX's KMI All Share Index)" className="ml-1.5 rounded bg-teal-50 px-1 py-px align-middle text-[10px] font-semibold text-teal-700 ring-1 ring-inset ring-teal-600/20">
      S
    </span>
  );
}

export function ShariahBadge({ compliant }: { compliant: boolean | null }) {
  if (compliant == null) return null;
  return compliant ? (
    <span title="Listed in PSX's KMI All Share Index of Shariah-compliant stocks" className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-inset ring-teal-600/20">
      ☪ Shariah compliant
    </span>
  ) : (
    <span title="Not in PSX's KMI All Share Index of Shariah-compliant stocks" className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-500/20">
      Not Shariah compliant
    </span>
  );
}

export function LimitedBadge() {
  return (
    <span title="Debt and cash data aren't available, so this score is capped at 69" className="inline-flex whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
      Limited data
    </span>
  );
}
