import type { MetadataRoute } from "next";
import { SITE_URL, salesNow } from "@/lib/seo";

/** Every page search engines should know about: the sales, the deals and one page per brand. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sales = await salesNow();
  return [
    { url: SITE_URL, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE_URL}/deals`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    ...(sales?.brands ?? []).map((b) => ({ url: `${SITE_URL}/brands/${b.slug}`, changeFrequency: "daily" as const, priority: 0.9 })),
  ];
}
