import type { Metadata } from "next";
import Watchlist from "@/components/Watchlist";

export const metadata: Metadata = { title: "Watchlist", robots: { index: false } }; // personal: nothing for search engines

export default function WatchlistPage() {
  return <Watchlist />;
}
