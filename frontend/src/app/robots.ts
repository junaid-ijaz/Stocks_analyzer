import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/** Search engines may read everything except the API. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
