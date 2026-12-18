import Link from "next/link";

export default function NotFound() {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center">
      <p className="font-medium">We couldn&apos;t find that page.</p>
      <p className="mt-1 text-sm text-zinc-500">If you were looking for a brand, it may not be one we follow yet.</p>
      <Link href="/" className="mt-4 inline-block text-sm text-emerald-700 hover:underline">See every brand&apos;s sale</Link>
    </div>
  );
}
