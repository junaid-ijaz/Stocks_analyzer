import Link from "next/link";

export default function NotFound() {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center">
      <p className="font-medium">We couldn&apos;t find that page or company.</p>
      <p className="mt-1 text-sm text-zinc-500">If you were looking for a company, try the search box with its PSX symbol, such as OGDC.</p>
      <Link href="/" className="mt-4 inline-block text-sm text-emerald-700 hover:underline">Back to all stocks</Link>
    </div>
  );
}
