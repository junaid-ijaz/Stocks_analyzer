import type { Metadata } from "next";
import { Suspense } from "react";
import NewsFeed from "@/components/NewsFeed";
import NewsMood from "@/components/NewsMood";
import { apiGet, type MarketNews } from "@/lib/api";
import { MARKET_DATA } from "@/lib/features";

export const metadata: Metadata = {
  title: "Pakistan stock market news and what it means",
  description: "Business headlines from Pakistani newspapers, with the likely effect on the PSX and each sector.",
  alternates: { canonical: "/news" },
};

export default function NewsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Market news</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">Is the news good or bad for the stock market, and which sectors does it affect?</p>
      </div>
      {MARKET_DATA && (
        <Suspense fallback={<div className="h-56 animate-pulse rounded-xl bg-zinc-200/60" />}>
          <NewsMood />
        </Suspense>
      )}
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />}>
        <News />
      </Suspense>
    </div>
  );
}

async function News() {
  let news: MarketNews;
  try {
    news = await apiGet<MarketNews>("/api/news");
  } catch {
    return <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">Could not load the news. Please try again in a minute.</div>;
  }
  return <NewsFeed news={news} />;
}
