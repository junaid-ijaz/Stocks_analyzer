import type { MetadataRoute } from "next";
import { PRODUCT_SITEMAPS as FILES, PRODUCTS_PER_SITEMAP as PER_FILE, SITE_URL, listedProducts } from "@/lib/seo";

/** Product pages, split into files (Google reads at most 50,000 a file), at /p/sitemap/<id>.xml. */

export async function generateSitemaps() {
  return Array.from({ length: FILES }, (_, id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  const found = await listedProducts(id * PER_FILE, PER_FILE);
  return (found?.products ?? []).map((p) => ({
    url: `${SITE_URL}/p/${p.slug}/${encodeURIComponent(p.handle)}`,
    lastModified: new Date(p.last_seen),
    changeFrequency: "daily" as const,
    priority: 0.6,
  }));
}
