import Link from "next/link";
import { Suspense } from "react";
import LatestNews from "@/components/LatestNews";
import NewsMood from "@/components/NewsMood";
import MarketTable from "@/components/MarketTable";
import RequiredReturn from "@/components/RequiredReturn";
import RefreshStatus from "@/components/RefreshStatus";
import SectorMoves from "@/components/charts/SectorMoves";
import ValuationMap from "@/components/charts/ValuationMap";
import { apiGet, type Group, type Market } from "@/lib/api";
import { changeColor, pct } from "@/lib/format";

const GROUPS: { key: Group; label: string }[] = [
  { key: "all", label: "All stocks" },
  { key: "kse100", label: "KSE-100" },
  { key: "kse30", label: "KSE-30" },
];

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<MarketSkeleton />}>
      <MarketPage searchParams={searchParams} />
    </Suspense>
  );
}

function MarketSkeleton() {
  return <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />;
}

async function MarketPage({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { group: wanted, sector } = await searchParams;
  const group = GROUPS.find((g) => g.key === wanted) ?? GROUPS[0];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{group.key === "all" ? "All PSX stocks" : group.label} at a glance</h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-600">
            Each company gets an estimated fair value (is the share undervalued or overvalued?) and a financial health score out of
            100 (is the business itself sound?). Open a company to see how both were worked out and what its latest
            announcements might mean.
          </p>
        </div>
        <nav aria-label="Choose which stocks to show" className="flex rounded-lg border border-zinc-200 bg-white p-1">
          {GROUPS.map((g) => (
            <Link
              key={g.key}
              href={g.key === "all" ? "/" : `/?group=${g.key}`}
              aria-current={g.key === group.key ? "page" : undefined}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${g.key === group.key ? "bg-emerald-600 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
            >
              {g.label}
            </Link>
          ))}
        </nav>
      </div>
      <Suspense key={group.key} fallback={<MarketSkeleton />}>
        <MarketSection group={group.key} sector={typeof sector === "string" ? sector : ""} />
      </Suspense>
    </div>
  );
}

async function MarketSection({ group, sector }: { group: Group; sector: string }) {
  let market: Market;
  try {
    market = await apiGet<Market>(`/api/market?group=${group}`);
  } catch (err) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        Could not load market data: {(err as Error).message}. Is the backend running on port 8000?
      </div>
    );
  }

  const stocks = market.stocks;
  const up = stocks.filter((s) => (s.change_pct ?? 0) > 0).length;
  const down = stocks.filter((s) => (s.change_pct ?? 0) < 0).length;
  const analysed = stocks.filter((s) => s.valuation_label);
  const cheap = analysed.filter((s) => s.valuation_label === "Undervalued").length;
  const strong = analysed.filter((s) => (s.quality_score ?? 0) >= 70).length;
  const weighted = stocks.reduce((sum, s) => sum + (s.change_pct ?? 0) * (s.weight_pct ?? 0), 0) / 100;

  const stats = [
    { label: "Index move (weighted)", value: pct(weighted, 2), color: changeColor(weighted) },
    { label: "Advancers / decliners", value: `${up} / ${down}`, color: "" },
    { label: "Undervalued", value: `${cheap} of ${analysed.length}`, color: "text-emerald-700" },
    { label: "Health 70+", value: `${strong} of ${analysed.length}`, color: "text-emerald-700" },
  ];

  return (
    <div className="space-y-4">
      <RequiredReturn current={market.required_return} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-zinc-200 bg-white p-4">
            <div className="text-xs text-zinc-500">{s.label}</div>
            <div className={`mt-1 text-xl font-semibold tabular-nums ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Link href="/portfolio" className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 hover:border-emerald-400">
          <span>
            <span className="font-semibold">How healthy is your portfolio?</span>
            <span className="block text-sm text-zinc-600">Add the shares you own and get a simple check-up: what looks good, and what to watch.</span>
          </span>
          <span className="shrink-0 text-sm font-medium text-emerald-700">Check it →</span>
        </Link>
        <Link href="/dividends" className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 hover:border-emerald-400">
          <span>
            <span className="font-semibold">Want a monthly income from dividends?</span>
            <span className="block text-sm text-zinc-600">Choose an amount and see how much to invest, and in which steady dividend payers.</span>
          </span>
          <span className="shrink-0 text-sm font-medium text-emerald-700">Plan it →</span>
        </Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl border border-zinc-200 bg-white p-5 lg:col-span-3">
          <h2 className="font-semibold">Valuation map</h2>
          <p className="mb-3 text-sm text-zinc-600">Which companies are undervalued, and which are strong? Pick a group to see who is in it.</p>
          <ValuationMap rows={stocks} />
        </section>
        <section className="rounded-xl border border-zinc-200 bg-white p-5 lg:col-span-2">
          <h2 className="font-semibold">Sectors today</h2>
          <p className="mb-3 text-sm text-zinc-600">Price change, weighted by company size.</p>
          <SectorMoves rows={stocks} />
        </section>
      </div>
      <Suspense fallback={<div className="h-44 animate-pulse rounded-xl bg-zinc-200/60" />}>
        <NewsMood compact />
      </Suspense>
      <Suspense fallback={<div className="h-72 animate-pulse rounded-xl bg-zinc-200/60" />}>
        <LatestNews />
      </Suspense>
      <div className="flex justify-end">
        <RefreshStatus initial={market.refresh} loaded={market.loaded} total={stocks.length} />
      </div>
      <MarketTable key={sector} rows={stocks} initialSector={sector} />
    </div>
  );
}
