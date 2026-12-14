import type { Metadata } from "next";
import ComingSoon from "@/components/ComingSoon";
import { MARKET_DATA } from "@/lib/features";
import { Suspense } from "react";
import IncomePlanner from "@/components/IncomePlanner";
import JsonLd, { breadcrumbLd, toolLd } from "@/components/JsonLd";
import { MoreTools } from "@/components/ToolCards";

const DESCRIPTION = "Choose the income you want each month, quarter or year and see how much to invest, and in which steady dividend-paying PSX companies, after dividend tax. Test the plan on past years.";

export const metadata: Metadata = {
  title: "PSX dividend income planner",
  description: DESCRIPTION,
  ...(MARKET_DATA ? {} : { robots: { index: false, follow: true } }),
  alternates: { canonical: "/dividends" },
};

export default function DividendsPage() {
  if (!MARKET_DATA) return <ComingSoon title="The dividend income planner is coming soon"><p>Choose the income you want each month and see how much to invest, and in which steady dividend payers, after dividend tax.</p></ComingSoon>;
  return (
    <div className="space-y-8">
      <JsonLd data={[
        toolLd("Dividend income planner", "/dividends", DESCRIPTION),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], ["Dividend income planner", "/dividends"]]),
      ]} />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />}>
        <IncomePlanner />
      </Suspense>
      <MoreTools current="/dividends" />
    </div>
  );
}
