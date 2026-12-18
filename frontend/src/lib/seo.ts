import { cacheLife } from "next/cache";
import { API_URL, type BrandPage, type Deal, type Sales } from "./api";

/** The live site's address, for sitemap and robots (metadata uses metadataBase in layout.tsx). */
export const SITE_URL = "https://fairlightvalue.com";

/**
 * The API's answers, cached for a few minutes: brands are read every few hours, so the pages
 * can be built once and served to everyone. Null when the API is down, so the page still shows.
 */
async function cached<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function salesNow(): Promise<Sales | null> {
  "use cache";
  cacheLife("minutes");
  return cached<Sales>("/api/sales");
}

/** Undefined: no such brand. Null: the API is down. */
export async function brandPage(slug: string): Promise<BrandPage | null | undefined> {
  "use cache";
  cacheLife("minutes");
  try {
    const res = await fetch(`${API_URL}/api/brands/${encodeURIComponent(slug)}`);
    if (res.status === 404) return undefined;
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function bestDeals(perBrand: number, limit: number): Promise<Deal[] | null> {
  "use cache";
  cacheLife("minutes");
  return (await cached<{ deals: Deal[] }>(`/api/deals?per_brand=${perBrand}&limit=${limit}`))?.deals ?? null;
}
