import type { MetadataRoute } from "next";

/** What a phone needs to install the site as an app: its name, icons and colours. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Fairlight Value: sales in Pakistan",
    short_name: "Fairlight",
    description: "Which brands in Pakistan are on sale right now, how big the discounts really are, and alerts when prices drop.",
    start_url: "/?utm_source=installed_app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf7f2",
    theme_color: "#faf7f2",
    lang: "en-PK",
    categories: ["shopping", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Best deals", url: "/deals", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Your alerts", url: "/account", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
