import { apiGet, type MarketNews } from "@/lib/api";
import NewsCarousel from "./NewsCarousel";

/** Home page: the newest stories that are likely to matter. */
export default async function LatestNews() {
  const news = await apiGet<MarketNews>("/api/news").catch(() => null);
  const items = news?.items.filter((n) => n.kind === "news" && n.effect !== "neutral").slice(0, 10) ?? [];
  return items.length ? <NewsCarousel items={items} total={news!.items.length} /> : null;
}
