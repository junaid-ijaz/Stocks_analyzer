import type { Metadata } from "next";
import { Suspense } from "react";
import IncomePlanner from "@/components/IncomePlanner";

export const metadata: Metadata = {
  title: "PSX dividend income planner",
  description: "Choose the income you want each month, quarter or year and see how much to invest, and in which steady dividend-paying PSX companies, after dividend tax. Test the plan on past years.",
  alternates: { canonical: "/dividends" },
};

export default function DividendsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />}>
      <IncomePlanner />
    </Suspense>
  );
}
