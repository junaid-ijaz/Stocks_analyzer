import type { Metadata } from "next";
import ToolCards from "@/components/ToolCards";

export const metadata: Metadata = {
  title: "Free tools for PSX investors",
  description: "Free calculators and planners for Pakistan Stock Exchange investors: dividend income planner, zakat calculator with your shares, and a portfolio check-up.",
  alternates: { canonical: "/tools" },
};

export default function ToolsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tools</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">Free calculators and planners for investing on the Pakistan Stock Exchange, using today&apos;s prices.</p>
      </div>
      <ToolCards />
    </div>
  );
}
