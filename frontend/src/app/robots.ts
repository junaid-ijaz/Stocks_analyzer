import type { MetadataRoute } from "next";
import { PRODUCT_SITEMAPS, SITE_URL } from "@/lib/seo";

/** Search engines may read everything except the API and people's own pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/account", "/alerts/"] },
    // The pages, then the product pages in files of their own.
    sitemap: [`${SITE_URL}/sitemap.xml`, ...Array.from({ length: PRODUCT_SITEMAPS }, (_, i) => `${SITE_URL}/p/sitemap/${i}.xml`)],
    host: SITE_URL,
  };
}
