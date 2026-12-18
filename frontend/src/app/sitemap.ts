import type { MetadataRoute } from "next";
import { SITE_URL, salesNow } from "@/lib/seo";
import { TOPICS } from "@/lib/topics";

/** Every page search engines should know about: the sales, each kind of sale, every brand, and when each last changed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sales = await salesNow();
  const latest = sales?.checked_at ? new Date(sales.checked_at) : undefined;
  return [
    { url: SITE_URL, lastModified: latest, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE_URL}/deals`, lastModified: latest, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/brands`, lastModified: latest, changeFrequency: "daily", priority: 0.8 },
    ...TOPICS.map((t) => ({ url: `${SITE_URL}/sale/${t.key}`, lastModified: latest, changeFrequency: "hourly" as const, priority: 0.8 })),
    ...(sales?.brands ?? []).map((b) => ({
      url: `${SITE_URL}/brands/${b.slug}`, lastModified: b.checked_at ? new Date(b.checked_at) : undefined, changeFrequency: "daily" as const, priority: 0.9,
    })),
    ...(sales?.elsewhere ?? []).map((e) => ({ url: `${SITE_URL}/brands/${e.slug}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    { url: `${SITE_URL}/about`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
