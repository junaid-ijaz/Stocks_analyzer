export const fmt = (n: number | null | undefined, digits = 2) =>
  n == null || Number.isNaN(n)
    ? "—"
    : n.toLocaleString("en-PK", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const pct = (n: number | null | undefined, digits = 1, sign = true) => {
  if (n == null) return "—";
  const text = n.toFixed(digits);
  if (Number(text) === 0) return `${(0).toFixed(digits)}%`; // avoid "-0%"
  return `${sign && n > 0 ? "+" : ""}${text}%`;
};

/** Rupees to a short form: 1.32T, 19.5B, 450M. */
export const rs = (n: number | null | undefined) => {
  if (n == null) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `Rs ${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `Rs ${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `Rs ${(n / 1e6).toFixed(0)}M`;
  return `Rs ${fmt(n, 0)}`;
};

export const changeColor = (n: number | null | undefined) =>
  n == null || n === 0 ? "text-zinc-500" : n > 0 ? "text-emerald-600" : "text-rose-600";

export const labelStyle: Record<string, string> = {
  Undervalued: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  "Fairly valued": "bg-zinc-100 text-zinc-700 ring-zinc-500/20",
  Overvalued: "bg-rose-50 text-rose-700 ring-rose-600/20",
  "Cheap but weak": "bg-amber-50 text-amber-800 ring-amber-600/20",
  "Check the data": "bg-zinc-50 text-zinc-600 ring-zinc-400/30",
  "Loss-making": "bg-amber-50 text-amber-800 ring-amber-600/20",
  "Not enough data": "bg-zinc-50 text-zinc-500 ring-zinc-400/20",
};

export const gradeColor = (score: number | null | undefined) =>
  score == null ? "text-zinc-400" : score >= 70 ? "text-emerald-600" : score >= 45 ? "text-amber-600" : "text-rose-600";
