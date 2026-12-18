import type { MetadataRoute } from "next";
import { POPULAR_MONTHLY } from "@/lib/salaryTax";
import { SITE_URL, salesNow } from "@/lib/seo";
import { TOOLS } from "@/lib/tools";

/** Every page search engines should know about: the sales, one page per brand, and the tools. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sales = await salesNow();
  return [
    { url: SITE_URL, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE_URL}/deals`, changeFrequency: "hourly", priority: 0.9 },
    ...(sales?.brands ?? []).map((b) => ({ url: `${SITE_URL}/brands/${b.slug}`, changeFrequency: "daily" as const, priority: 0.9 })),
    { url: `${SITE_URL}/tools`, changeFrequency: "monthly", priority: 0.5 },
    ...TOOLS.map((t) => ({ url: `${SITE_URL}${t.href}`, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...POPULAR_MONTHLY.map((m) => ({ url: `${SITE_URL}/salary-tax/${m}`, changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
