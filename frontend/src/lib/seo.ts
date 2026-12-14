import { cacheLife } from "next/cache";
import { API_URL, type BrokerList, type MarketRow, type SearchCompany } from "./api";
import { fmt } from "./format";

/** The live site's address, for sitemap and robots (metadata uses metadataBase in layout.tsx). */
export const SITE_URL = "https://fairlightvalue.com";

/**
 * A company's headline figures for titles, descriptions and share images. Cached for about
 * an hour: search engines and link previews don't need the latest tick, and the API is spared.
 * Null for a symbol that isn't listed; other failures throw, so they are not cached.
 */
export async function stockSummary(symbol: string): Promise<MarketRow | null> {
  "use cache";
  cacheLife("hours");
  const res = await fetch(`${API_URL}/api/stocks/${encodeURIComponent(symbol)}/summary`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`summary for ${symbol}: API error ${res.status}`);
  return res.json();
}

/** Every listed company, for the sitemap. Not cached: the sitemap is fetched rarely and should be complete. */
export async function allCompanies(): Promise<SearchCompany[]> {
  const res = await fetch(`${API_URL}/api/search`, { cache: "no-store" });
  if (!res.ok) throw new Error(`company list: API error ${res.status}`);
  return res.json();
}

/** "OGDC fair value, share price and dividend": what people search for, within ~60 characters with the site name. */
export function stockTitle(symbol: string) {
  return `${symbol} fair value, share price and dividend`;
}

/** One or two plain sentences with the figures people look for. No advice: estimates, worded as such. */
export function stockDescription(s: MarketRow) {
  const parts: string[] = [];
  const name = s.name && s.name !== s.symbol ? `${s.name} (${s.symbol})` : s.symbol;
  parts.push(s.price != null ? `${name} share price Rs ${fmt(s.price)}` : name);
  if (s.fair_value != null && s.upside_pct != null) {
    // upside_pct: how far the fair value is above (+) or below (-) the price.
    const gap = Math.abs(s.upside_pct).toFixed(0);
    parts.push(`estimated fair value Rs ${fmt(s.fair_value)} (${gap}% ${s.upside_pct >= 0 ? "above" : "below"} the price)`);
  } else if (s.valuation_label === "Loss-making") {
    parts.push("currently loss-making");
  }
  if (s.quality_score != null) parts.push(`financial health ${s.quality_score}/100`);
  if (s.dividend_yield_pct != null && s.dividend_yield_pct > 0) parts.push(`dividend yield ${s.dividend_yield_pct.toFixed(1)}%`);
  return `${parts.join(", ")}. How each figure is worked out, explained in plain language. Not investment advice.`;
}

/** Fallback when the figures can't be loaded: still specific to the company. */
export function stockDescriptionFallback(symbol: string) {
  return `${symbol} on the Pakistan Stock Exchange: estimated fair value, financial health score, dividends, news and price history, explained in plain language.`;
}

/** PSX's brokers, for the broker finder: built on the server so search engines read the list. Null if the API is down. */
export async function brokerList(): Promise<BrokerList | null> {
  "use cache";
  cacheLife("hours");
  try {
    const res = await fetch(`${API_URL}/api/brokers`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
