import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/** Search engines may read everything except the API and people's own pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/account", "/alerts/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
