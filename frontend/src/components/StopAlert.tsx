"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { stopAlert } from "@/app/actions";

/** A button, not an automatic stop: some mail apps open every link in an email to check it. */
export default function StopAlert({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<{ brand?: string; error?: string } | null>(null);
  if (done?.brand) {
    return (
      <div className="space-y-4">
        <p className="text-lg">Done. You won&apos;t get any more emails about <span className="font-display text-xl">{done.brand}</span>.</p>
        <Link href="/account" className="inline-block text-sm text-muted underline underline-offset-4 hover:text-ink">See your other alerts</Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <button type="button" disabled={pending || !token} onClick={() => start(async () => setDone(await stopAlert(token)))}
        className="cursor-pointer rounded-full bg-ink px-7 py-3.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-50">
        {pending ? "Stopping…" : "Stop this alert"}
      </button>
      {done?.error && <p role="alert" className="text-sale">{done.error}</p>}
    </div>
  );
}
