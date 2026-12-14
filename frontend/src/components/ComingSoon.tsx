import ToolCards from "./ToolCards";

const COMING = [
  "An estimated fair value for every PSX company",
  "A financial health score out of 100",
  "Dividend income planner and portfolio check-up",
  "Watchlists and price alerts",
];

/**
 * Shown in place of anything built on PSX's prices and company data, while we arrange
 * PSX's data licence (see lib/features.ts). The tools that don't need that data still work.
 */
export default function ComingSoon({ title, children, list = true }: { title: string; children?: React.ReactNode; list?: boolean }) {
  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-linear-to-b from-emerald-50 to-white px-5 py-8 sm:px-10 sm:py-12">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
          Coming soon
        </span>
        <h1 className="mt-4 max-w-2xl text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{title}</h1>
        <div className="mt-3 max-w-2xl space-y-2 text-zinc-600">
          {children}
          <p>
            We&apos;re arranging a data licence with the Pakistan Stock Exchange, so that the share prices and company figures you see here
            are properly licensed. Until then, the free tools below work today.
          </p>
        </div>
        {list && (
          <ul className="mt-6 grid max-w-2xl gap-2 text-sm text-zinc-700 sm:grid-cols-2">
            {COMING.map((c) => (
              <li key={c} className="flex gap-2">
                <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10 3.5 3.5L15 7" /></svg>
                {c}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="tools-now" className="space-y-3">
        <h2 id="tools-now" className="font-semibold">Free tools you can use now</h2>
        <ToolCards />
      </section>
    </div>
  );
}
