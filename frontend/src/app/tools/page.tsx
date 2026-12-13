import type { Metadata } from "next";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import ToolCards from "@/components/ToolCards";
import { SITE_URL } from "@/lib/seo";
import { TOOLS } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free tools for PSX investors",
  description: "Free calculators and planners for Pakistan Stock Exchange investors: dividend income planner, zakat calculator with your shares, salary tax calculator and a portfolio check-up.",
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
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">Free calculators and planners for investing on the Pakistan Stock Exchange, using today&apos;s prices.</p>
      </div>
      <ToolCards />
    </div>
  );
}
