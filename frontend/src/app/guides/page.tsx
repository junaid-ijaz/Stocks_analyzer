import type { Metadata } from "next";
import Link from "next/link";
import JsonLd, { breadcrumbLd } from "@/components/JsonLd";
import { CAPS } from "@/components/Sale";
import { GUIDES } from "@/lib/guides";

export const metadata: Metadata = {
  title: "Sale guides: when brands have sales, and how to shop them",
  description: "Plain guides to shopping sales in Pakistan: the sale calendar, how to spot a real sale, and what lawn, pret and unstitched mean.",
  alternates: { canonical: "/guides" },
};

export default function GuidesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <JsonLd data={breadcrumbLd([["Sales", "/"], ["Guides", "/guides"]])} />
      <header className="rise max-w-2xl">
        <div className={`${CAPS} text-gold`}>Guides</div>
        <h1 className="mt-5 font-display text-5xl font-light leading-[1.05] tracking-tight sm:text-6xl">Shop sales <em className="font-normal text-sale">like you mean it</em></h1>
        <p className="mt-5 text-lg leading-relaxed text-muted">When the sales come, what the banners really mean, and the words on every price tag.</p>
      </header>
      <ul className="grid gap-4 md:grid-cols-3">
        {GUIDES.map((g, i) => (
          <li key={g.slug}>
            <Link href={`/guides/${g.slug}`} className="group flex h-full flex-col justify-between gap-6 rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-ink/40">
              <span>
                <span className="font-display text-3xl font-light text-gold">{String(i + 1).padStart(2, "0")}</span>
                <span className="mt-3 block font-display text-2xl leading-tight tracking-tight group-hover:text-sale">{g.title}</span>
                <span className="mt-3 block text-sm leading-relaxed text-muted">{g.intro}</span>
              </span>
              <span className="text-sm font-medium text-ink">Read the guide <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">→</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
