import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ShariahBadge } from "@/components/Badge";
import { EarningsCard, PerformanceRow, RiskCard, TechnicalCard } from "@/components/AnalysisCards";
import Calculator from "@/components/Calculator";
import DividendCard from "@/components/DividendCard";
import InsiderCard from "@/components/InsiderCard";
import NewsPanel from "@/components/NewsPanel";
import Overview from "@/components/Overview";
import PeerTable from "@/components/PeerTable";
import { BuyingCard, TargetCard } from "@/components/PriceTargets";
import RequiredReturn from "@/components/RequiredReturn";
import MarginChart from "@/components/charts/MarginChart";
import PeerChart from "@/components/charts/PeerChart";
import PriceChart from "@/components/charts/PriceChart";
import { Card, MetricBars, QualityCard, RangeBar, ValuationCard } from "@/components/StockCards";
import { WatchButtons } from "@/components/WatchButtons";
import ComingSoon from "@/components/ComingSoon";
import { ApiError, apiGet, type StockAnalysis } from "@/lib/api";
import { MARKET_DATA } from "@/lib/features";
import { changeColor, fmt, pct, rs } from "@/lib/format";
import { stockDescription, stockDescriptionFallback, stockSummary, stockTitle } from "@/lib/seo";

const SECTIONS = [
  ["overview", "Overview"], ["buying", "Buy and sell"], ["targets", "Target price"], ["chart", "Price history"], ["earnings", "Earnings"],
  ["valuation", "Valuation"], ["health", "Health"], ["dividends", "Dividends"], ["risks", "Risks"], ["timing", "Timing"], ["insiders", "Insiders"], ["peers", "Competitors"], ["calculator", "Calculator"],
];

export async function generateMetadata({ params }: PageProps<"/stock/[symbol]">): Promise<Metadata> {
  const symbol = (await params).symbol.toUpperCase();
  // Not for search engines until the page has its figures back.
  if (!MARKET_DATA) return { title: `${symbol}: coming soon`, robots: { index: false, follow: true } };
  const path = `/stock/${encodeURIComponent(symbol)}`; // one address per company, whatever the case typed
  let summary;
  try {
    summary = await stockSummary(symbol);
  } catch {
    // API unreachable: a plain title now beats no page; the next crawl gets the figures.
    return { title: stockTitle(symbol), description: stockDescriptionFallback(symbol), alternates: { canonical: path } };
  }
  if (!summary) return { title: `${symbol} not found`, robots: { index: false } };
  const title = stockTitle(symbol);
  const description = stockDescription(summary);
  return {
    title,
    description,
    alternates: { canonical: path },
    // Metadata merges shallowly: a page's openGraph replaces the layout's, so repeat its fields.
    openGraph: { title: `${symbol} · ${summary.name}`, description, url: path, type: "website", siteName: "Fairlight Value", locale: "en_PK" },
    twitter: { card: "summary_large_image", title: `${symbol} · ${summary.name}`, description },
  };
}

export default function StockPage({ params }: PageProps<"/stock/[symbol]">) {
  if (!MARKET_DATA) {
    return (
      <ComingSoon title="Company pages are coming soon">
        <p>Each company will get its share price, an estimated fair value, a health score, dividends and news, explained in plain language.</p>
      </ComingSoon>
    );
  }
  return (
    <Suspense fallback={<StockSkeleton />}>
      <Stock params={params} />
    </Suspense>
  );
}

function StockSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-20 animate-pulse rounded-xl bg-zinc-200/60" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />
        <div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />
      </div>
    </div>
  );
}

async function Stock({ params }: { params: PageProps<"/stock/[symbol]">["params"] }) {
  const { symbol } = await params;
  let data: StockAnalysis;
  try {
    data = await apiGet<StockAnalysis>(`/api/stocks/${encodeURIComponent(symbol.toUpperCase())}`);
  } catch (err) {
    // A real 404, so search engines drop the address rather than index an error page.
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center">
        <p className="font-medium">Could not load this company.</p>
        <p className="mt-1 text-sm text-zinc-500">{(err as Error).message}</p>
        <Link href="/" className="mt-4 inline-block text-sm text-emerald-700 hover:underline">Back to all stocks</Link>
      </div>
    );
  }

  const c = data.company;
  const o = data.outlook;
  const keyStats = [
    ["P/E (TTM)", fmt(c.pe_ttm, 2)],
    ["Market cap", rs(c.market_cap)],
    ["Day range", `${fmt(c.low)} – ${fmt(c.high)}`],
    ["Volume", fmt(c.volume, 0)],
    ["1-year change", pct(c.change_1y_pct)],
    ["YTD change", pct(c.change_ytd_pct)],
    ["Free float", c.free_float_pct != null ? `${c.free_float_pct}%` : "—"],
    ["Fiscal year end", c.fiscal_year_end ?? "—"],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{c.sector}</span>
            <ShariahBadge compliant={data.shariah.compliant} />
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {c.symbol} <span className="font-normal text-zinc-500">· {c.name}</span>
          </h1>
          {c.as_of && <div className="mt-1 text-xs text-zinc-500">As of {c.as_of}</div>}
          <WatchButtons symbol={c.symbol} price={c.price} buy={o.buying.strategies[1]?.price ?? null} sell={o.buying.sell?.some ?? null} />
        </div>
        <div className="text-right">
          <div className="text-3xl font-semibold tabular-nums">Rs {fmt(c.price)}</div>
          <div className={`text-sm tabular-nums ${changeColor(c.change)}`}>
            {c.change != null && c.change > 0 ? "+" : ""}{fmt(c.change)} ({pct(c.change_pct, 2)})
          </div>
        </div>
        {c.week52_low != null && c.week52_high != null && c.price != null && (
          <div className="w-full">
            <div className="mb-1.5 text-xs text-zinc-500">52-week range</div>
            <RangeBar low={c.week52_low} high={c.week52_high} value={c.price} lowLabel={`Low ${fmt(c.week52_low)}`} highLabel={`High ${fmt(c.week52_high)}`} />
          </div>
        )}
      </div>

      <RequiredReturn current={data.required_return} />
      <Overview data={data} />

      <nav aria-label="Sections" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 text-xs">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-zinc-700 hover:bg-zinc-100">{label}</a>
        ))}
      </nav>

      <BuyingCard key={c.symbol} buying={o.buying} fairValue={data.valuation.fair_value} price={c.price} />
      <TargetCard targets={o.targets} symbol={c.symbol} price={c.price} />

      <Card id="chart" title="Price history">
        <PriceChart key={c.symbol} symbol={c.symbol} fairValue={data.valuation.fair_value} />
        <PerformanceRow t={o.technical} />
      </Card>

      <EarningsCard e={o.earnings} ttmSource={data.valuation.ttm_eps_source} />

      <div className="grid gap-4 lg:grid-cols-2">
        <ValuationCard v={data.valuation} e={o.earnings} d={data.dividends} q={data.quality} basis={o.basis} />
        <QualityCard q={data.quality} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <DividendCard key={c.symbol} symbol={c.symbol} initial={data.dividends} />
        <div className="space-y-4">
          <RiskCard risks={o.risks} />
          <TechnicalCard t={o.technical} />
        </div>
      </div>

      <InsiderCard key={`insiders-${c.symbol}`} symbol={c.symbol} />

      <Card id="peers" title="Compare With Competitors" aside={<span className="text-xs capitalize text-zinc-500">{c.sector?.toLowerCase()}</span>}>
        <PeerTable key={c.symbol} symbol={c.symbol} peers={data.peers} />
        <PeerChart symbol={c.symbol} peers={data.peers} />
      </Card>

      <Calculator key={`${c.symbol}-${data.required_return}`} price={c.price} targets={o.targets} dividend={data.dividends.dps_last_12m} />

      <nav aria-label="Tools for this company" className="grid gap-3 sm:grid-cols-2">
        <Link href={`/zakat?add=${encodeURIComponent(c.symbol)}`} className="group rounded-xl border border-zinc-200 bg-white p-4 hover:border-emerald-400">
          <span className="block font-medium">Own {c.symbol}? Work out your zakat on it</span>
          <span className="mt-0.5 block text-sm text-zinc-600">The zakat calculator opens with {c.symbol} added, at today&apos;s price.</span>
          <span className="mt-2 block text-sm font-medium text-emerald-700 group-hover:text-emerald-800">Zakat calculator →</span>
        </Link>
        <Link href="/dividends" className="group rounded-xl border border-zinc-200 bg-white p-4 hover:border-emerald-400">
          <span className="block font-medium">Want a monthly income from dividends?</span>
          <span className="mt-0.5 block text-sm text-zinc-600">See how much to invest, and in which steady dividend payers, for the income you want.</span>
          <span className="mt-2 block text-sm font-medium text-emerald-700 group-hover:text-emerald-800">Dividend income planner →</span>
        </Link>
      </nav>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <NewsPanel symbol={c.symbol} initial={data.news} summary={data.news_summary} />
        </div>
        <div className="space-y-4">
          <Card title="Key numbers">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {keyStats.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-zinc-500">{k}</dt>
                  <dd className="font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          {c.description && (
            <Card title="About">
              <p className="text-sm leading-relaxed text-zinc-600">{c.description}</p>
            </Card>
          )}
        </div>
      </div>

      <details className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <summary className="cursor-pointer font-semibold">More financial details</summary>
        <p className="mt-2 text-xs text-zinc-500">As published on PSX. Fiscal years end in {c.fiscal_year_end ?? "—"}.</p>
        <div className="mt-4 grid gap-8 lg:grid-cols-3">
          <MetricBars title="Sales by year (Rs)" table={c.annual} metric="Sales" />
          <MetricBars title="Profit after tax by year (Rs)" table={c.annual} metric="Profit after Taxation" />
          <div>
            <div className="mb-2 text-sm font-medium">Profit margins</div>
            <MarginChart ratios={c.ratios} />
          </div>
        </div>
      </details>
    </div>
  );
}
