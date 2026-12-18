import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <div className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-gold">Not found</div>
      <h1 className="mt-4 font-display text-4xl font-light tracking-tight">We couldn&apos;t find that page</h1>
      <p className="mt-4 text-muted">If you were looking for a brand, it may not be one we follow yet.</p>
      <Link href="/" className="mt-8 inline-block rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas hover:bg-sale">See what&apos;s on sale</Link>
    </div>
  );
}
