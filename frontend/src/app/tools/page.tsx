import type { Metadata } from "next";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import ToolCards from "@/components/ToolCards";
import { SITE_URL } from "@/lib/seo";
import { TOOLS } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free tools for Pakistan",
  description: "Free, private calculators for Pakistan: zakat with today's gold and silver prices, and salary tax under this year's slabs.",
  alternates: { canonical: "/tools" },
};

export default function ToolsPage() {
  return (
    <div className="space-y-5">
      <JsonLd data={[
        {
          "@type": "ItemList",
          name: "Free tools for Pakistan",
          itemListElement: TOOLS.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, url: `${SITE_URL}${t.href}` })),
        },
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"]]),
      ]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tools</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">Free, private calculators for money matters in Pakistan. Nothing you type is sent to us.</p>
      </div>
      <ToolCards />
    </div>
  );
}
