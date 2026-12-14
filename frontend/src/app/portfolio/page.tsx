import type { Metadata } from "next";
import ComingSoon from "@/components/ComingSoon";
import { MARKET_DATA } from "@/lib/features";
import JsonLd, { breadcrumbLd, toolLd } from "@/components/JsonLd";
import Portfolio from "@/components/Portfolio";
import { MoreTools } from "@/components/ToolCards";

const DESCRIPTION = "Add the Pakistan Stock Exchange shares you own and get a plain-language check-up: how spread out you are, what looks under- or overvalued, and the news that matters to you.";

export const metadata: Metadata = {
  title: "PSX portfolio check-up",
  description: DESCRIPTION,
  ...(MARKET_DATA ? {} : { robots: { index: false, follow: true } }),
  alternates: { canonical: "/portfolio" },
};

export default function PortfolioPage() {
  if (!MARKET_DATA) return <ComingSoon title="The portfolio check-up is coming soon"><p>Add the shares you own and get a plain-language check-up: how spread out you are, what looks good, and what to watch.</p></ComingSoon>;
  return (
    <div className="space-y-8">
      <JsonLd data={[
        toolLd("Portfolio check-up", "/portfolio", DESCRIPTION),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], ["Portfolio check-up", "/portfolio"]]),
      ]} />
      <Portfolio />
      <MoreTools current="/portfolio" />
    </div>
  );
}
