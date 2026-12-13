import type { MetadataRoute } from "next";
import { SITE_URL, allCompanies } from "@/lib/seo";

/**
 * Every page search engines should know about: the main pages and one page per listed company.
 * Built when asked (search engines fetch it now and then), so newly listed companies appear at once.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/?group=kse100`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/?group=kse30`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/dividends`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/news`, changeFrequency: "hourly", priority: 0.7 },
    { url: `${SITE_URL}/portfolio`, changeFrequency: "monthly", priority: 0.5 },
  ];
  let companies: Awaited<ReturnType<typeof allCompanies>> = [];
  try {
    companies = await allCompanies(); // largest first, so the most searched come first
  } catch {
    // API down: the main pages still go out; companies come back on the next fetch.
  }
  return [
    ...pages,
    ...companies.map((c) => ({ url: `${SITE_URL}/stock/${encodeURIComponent(c.symbol)}`, changeFrequency: "daily" as const, priority: 0.8 })),
  ];
}
