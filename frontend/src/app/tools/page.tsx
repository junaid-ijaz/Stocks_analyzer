import type { Metadata } from "next";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import ToolCards from "@/components/ToolCards";
import { SITE_URL } from "@/lib/seo";
import { MARKET_DATA } from "@/lib/features";
import { TOOLS } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free tools for PSX investors",
  description: MARKET_DATA
    ? "Free calculators and planners for Pakistan Stock Exchange investors: dividend income planner, zakat calculator with your shares, salary tax calculator and a portfolio check-up."
    : "Free, private calculators for Pakistan: zakat with today's gold and silver prices, salary tax under this year's slabs, and how to choose a stock broker.",
  alternates: { canonical: "/tools" },
};

export default function ToolsPage() {
  return (
    <div className="space-y-5">
      <JsonLd data={[
        {
          "@type": "ItemList",
          name: "Free tools for PSX investors",
          itemListElement: TOOLS.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, url: `${SITE_URL}${t.href}` })),
        },
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"]]),
      ]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tools</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">{MARKET_DATA ? "Free calculators and planners for investing on the Pakistan Stock Exchange, using today's prices." : "Free, private calculators for money matters in Pakistan. More tools for PSX investors are coming soon."}</p>
      </div>
      <ToolCards />
    </div>
  );
}
