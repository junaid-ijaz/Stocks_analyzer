import { cacheLife } from "next/cache";
import { API_URL, type BrandPage, type CaughtProduct, type Deal, type ProductPage, type Sales } from "./api";

/** The live site's address, for sitemap and robots (metadata uses metadataBase in layout.tsx). */
export const SITE_URL = "https://fairlightvalue.com";

/**
 * Product pages go in sitemap files of their own, a fixed number of them so robots.txt can list each:
 * room for 200,000 products; a file past the last product is simply empty.
 */
export const PRODUCT_SITEMAPS = 5;
export const PRODUCTS_PER_SITEMAP = 40000;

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

/** Undefined: we've never seen that product. Null: the API is down. */
export async function productPage(brand: string, handle: string): Promise<ProductPage | null | undefined> {
  "use cache";
  cacheLife("minutes");
  try {
    const res = await fetch(`${API_URL}/api/products/${encodeURIComponent(brand)}/${encodeURIComponent(handle)}`);
    if (res.status === 404) return undefined;
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Pieces whose "was" price is well above what they sold for before the sale. */
export async function caughtProducts(limit: number): Promise<CaughtProduct[] | null> {
  "use cache";
  cacheLife("minutes");
  return (await cached<{ products: CaughtProduct[] }>(`/api/products/caught?limit=${limit}`))?.products ?? null;
}

/** Product pages for a sitemap file: those in a shop and in stock. */
export async function listedProducts(offset: number, limit: number) {
  "use cache";
  cacheLife("hours");
  return cached<{ total: number; products: { slug: string; handle: string; last_seen: string }[] }>(`/api/products?offset=${offset}&limit=${limit}`);
}
