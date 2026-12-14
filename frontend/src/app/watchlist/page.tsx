import type { Metadata } from "next";
import ComingSoon from "@/components/ComingSoon";
import Watchlist from "@/components/Watchlist";
import { MARKET_DATA } from "@/lib/features";

export const metadata: Metadata = { title: "Watchlist", robots: { index: false } }; // personal: nothing for search engines

export default function WatchlistPage() {
  if (!MARKET_DATA) return <ComingSoon title="Watchlists and price alerts are coming soon"><p>Follow the companies you care about and get an email when a share reaches your price.</p></ComingSoon>;
  return <Watchlist />;
}
