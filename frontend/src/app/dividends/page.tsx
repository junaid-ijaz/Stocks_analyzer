import type { Metadata } from "next";
import { Suspense } from "react";
import IncomePlanner from "@/components/IncomePlanner";

export const metadata: Metadata = { title: "Dividend income planner" };

export default function DividendsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200/60" />}>
      <IncomePlanner />
    </Suspense>
  );
}
