import type { Metadata } from "next";
import { Suspense } from "react";
import { type Suggestion, adminGet } from "@/lib/admin";
import { Down } from "../ui";
import SuggestionList from "./list";

export const metadata: Metadata = { title: "Suggested brands" };

export default function SuggestionsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-sand/60" />}>
      <Suggestions />
    </Suspense>
  );
}

async function Suggestions() {
  const got = await adminGet<{ suggestions: Suggestion[] }>("/api/admin/suggestions", "/admin/suggestions");
  if ("down" in got) return <Down />;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl font-light tracking-tight">Suggested brands</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Brands visitors couldn&apos;t find, most asked for first. <strong className="text-ink">Check shop</strong> tells you whether we can read its
          prices; if we can, it gives the line to add to <code>backend/app/brands.py</code>. Mark it done once you&apos;ve added or turned it down.
        </p>
      </div>
      <SuggestionList suggestions={got.data.suggestions} />
    </div>
  );
}
