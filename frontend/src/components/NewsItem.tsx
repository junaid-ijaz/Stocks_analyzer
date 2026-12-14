import Link from "next/link";
import { MARKET_DATA } from "@/lib/features";
import type { Effect, MarketNewsItem } from "@/lib/api";

const STYLE: Record<Effect, string> = {
  positive: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  negative: "bg-rose-50 text-rose-800 ring-rose-200",
  mixed: "bg-amber-50 text-amber-800 ring-amber-200",
  neutral: "bg-zinc-50 text-zinc-600 ring-zinc-200",
};
export const ARROW: Record<Effect, string> = { positive: "▲", negative: "▼", mixed: "◆", neutral: "–" };
const WORDS: Record<Effect, string> = { positive: "Good for", negative: "Bad for", mixed: "Mixed for", neutral: "No clear effect" };
const WHO = { market: "the market", sector: "the sector", company: "the company", none: "" };

function effectLabel(n: MarketNewsItem): string {
  if (n.effect === "neutral") return WORDS.neutral;
  const who = n.scope === "sector" && n.sectors.length > 1 ? "some sectors" : WHO[n.scope];
  return `${WORDS[n.effect]} ${who}`;
}

const PKT = "Asia/Karachi";
export const newsDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: PKT });
const newsTime = (n: MarketNewsItem) => (n.date_only ? "" : new Date(n.published).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: PKT }));
export const newsWhen = (n: MarketNewsItem) => [shortDay(n.published), newsTime(n)].filter(Boolean).join(", ");
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: PKT });

export function EffectBadge({ item: n }: { item: MarketNewsItem }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${STYLE[n.effect]}`}>
      <span aria-hidden className="text-[9px]">{ARROW[n.effect]}</span>{effectLabel(n)}
    </span>
  );
}

export default function NewsItem({ item: n, onSector }: { item: MarketNewsItem; onSector?: (sector: string) => void }) {
  const helped = n.sectors.filter((s) => !s.company_only && s.effect === "positive");
  const hurt = n.sectors.filter((s) => !s.company_only && s.effect === "negative");
  const company = n.sectors.filter((s) => s.company_only);
  const time = onSector ? newsTime(n) : newsWhen(n); // the news page already groups by day
  return (
    <article>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        <EffectBadge item={n} />
        <span>{n.source}{time && ` · ${time}`}</span>
      </div>
      <h3 className="mt-1.5 font-medium leading-snug">
        <a href={n.url} target="_blank" rel="noreferrer" className="hover:text-emerald-700 hover:underline">{n.title}</a>
      </h3>
      {n.effect !== "neutral" && <p className="mt-1 text-sm text-zinc-600">{n.why}</p>}
      {(helped.length > 0 || hurt.length > 0 || company.length > 0 || n.companies.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <SectorList label="Helps" effect="positive" names={helped.map((s) => s.name)} onSector={onSector} />
          <SectorList label="Hurts" effect="negative" names={hurt.map((s) => s.name)} onSector={onSector} />
          {n.companies.map((c) => (
            MARKET_DATA
              ? <Link key={c.symbol} href={`/stock/${c.symbol}`} className="font-medium text-emerald-700 hover:underline">{c.symbol} <span className="font-normal text-zinc-600">{c.name}</span></Link>
              : <span key={c.symbol} className="font-medium text-zinc-800">{c.symbol} <span className="font-normal text-zinc-600">{c.name}</span></span>
          ))}
          {company.length > 0 && <SectorList label="Sector" effect="neutral" names={company.map((s) => s.name)} onSector={onSector} />}
        </div>
      )}
      {n.also.length > 0 && (
        <p className="mt-2 text-xs text-zinc-500">
          Also in {n.also.map((a, i) => <span key={a.url}>{i > 0 && ", "}<a href={a.url} target="_blank" rel="noreferrer" className="underline hover:text-zinc-800">{a.source}</a></span>)}
        </p>
      )}
    </article>
  );
}

function SectorList({ label, effect, names, onSector }: { label: string; effect: Effect; names: string[]; onSector?: (sector: string) => void }) {
  if (!names.length) return null;
  const color = { positive: "text-emerald-700", negative: "text-rose-700", mixed: "", neutral: "text-zinc-500" }[effect];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={`font-medium ${color}`}>{effect !== "neutral" && <span aria-hidden className="text-[9px]">{ARROW[effect]} </span>}{label}</span>
      {names.map((name) => onSector
        ? <button key={name} type="button" onClick={() => onSector(name)} className="cursor-pointer rounded-md bg-zinc-100 px-2 py-1 text-zinc-700 hover:bg-zinc-200">{name}</button>
        : <span key={name} className="rounded-md bg-zinc-100 px-2 py-1 text-zinc-700">{name}</span>)}
    </span>
  );
}
