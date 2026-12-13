import type { Metadata } from "next";
import { Suspense } from "react";
import IncomePlanner from "@/components/IncomePlanner";
import JsonLd, { breadcrumbLd, toolLd } from "@/components/JsonLd";
import { MoreTools } from "@/components/ToolCards";

const DESCRIPTION = "Choose the income you want each month, quarter or year and see how much to invest, and in which steady dividend-paying PSX companies, after dividend tax. Test the plan on past years.";

export const metadata: Metadata = {
  title: "PSX dividend income planner",
  description: DESCRIPTION,
  alternates: { canonical: "/dividends" },
};

export default function DividendsPage() {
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
