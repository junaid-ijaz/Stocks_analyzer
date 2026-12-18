"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteAccount, removeAlert, saveAlert, signOut } from "@/app/actions";
import { THRESHOLDS, thresholdLabel } from "./AlertButton";
import { FilterSelect } from "./Filters";
import { CAPS } from "./Sale";

type Row = { slug: string; name: string; min_off: number; status: string | null; max_off: number };
const OFFS = THRESHOLDS.map((t) => ({ key: String(t.off), label: t.label }));

/** Your alerts: change how big a sale must be, stop one, or add another brand. */
export function AlertList({ alerts, brands }: { alerts: Row[]; brands: { slug: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const [addOff, setAddOff] = useState("0");
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => setError((await fn()).error ?? null));
  const followed = new Set(alerts.map((a) => a.slug));
  const options = [{ key: "", label: "Choose a brand" }, ...brands.filter((b) => !followed.has(b.slug)).map((b) => ({ key: b.slug, label: b.name }))];

  return (
    <div className={`space-y-8 ${pending ? "opacity-70" : ""}`}>
      {alerts.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {alerts.map((a) => (
            <li key={a.slug} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 py-5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <div className="min-w-0">
                <Link href={`/brands/${a.slug}`} className="font-display text-2xl tracking-tight hover:text-sale">{a.name}</Link>
                <p className="mt-1 text-sm text-muted">
                  {a.status === "sale" ? <span className="text-sale">On sale now, up to {a.max_off}% off</span> : a.status ? "Not on sale right now" : "Not read yet"}
                </p>
              </div>
              <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-1 sm:col-start-2">
                <FilterSelect label="Email for" value={String(a.min_off)} options={OFFS} onChange={(v) => run(() => saveAlert(a.slug, Number(v)))} />
              </div>
              <button type="button" onClick={() => run(() => removeAlert(a.slug))} aria-label={`Stop alerts for ${a.name}`}
                className={`${CAPS} col-start-2 row-start-1 cursor-pointer justify-self-end text-muted underline decoration-line underline-offset-4 hover:text-sale sm:col-start-3`}>
                Stop
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-8 text-muted">
          You&apos;re not following any brands yet. Add one below, or tap <span className="text-ink">Alert me</span> on any brand&apos;s page.
        </p>
      )}

      <form onSubmit={(e) => { e.preventDefault(); if (adding) run(async () => { const r = await saveAlert(adding, Number(addOff)); if (!r.error) setAdding(""); return r; }); }}
        className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className={`${CAPS} mb-4 text-gold`}>Follow another brand</div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="sm:min-w-56"><FilterSelect label="Brand" value={adding} options={options} onChange={setAdding} /></div>
          <FilterSelect label="Email for" value={addOff} options={OFFS} onChange={setAddOff} />
          <button type="submit" disabled={!adding || pending}
            className="cursor-pointer rounded-full bg-ink px-6 py-2.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40 sm:ml-auto">
            Add alert
          </button>
        </div>
      </form>
      {error && <p role="alert" className="text-sm text-sale">{error}</p>}
    </div>
  );
}

/** Sign out, or delete the account and everything we keep about you. */
export function AccountActions() {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
      <button type="button" disabled={pending} onClick={() => start(() => signOut())}
        className="cursor-pointer rounded-full border border-ink px-5 py-2 font-medium transition-colors hover:bg-ink hover:text-canvas">Sign out</button>
      {confirming ? (
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-muted">Delete your account and all your alerts?</span>
          <button type="button" disabled={pending} onClick={() => start(async () => setError((await deleteAccount()).error ?? null))}
            className="cursor-pointer font-medium text-sale underline underline-offset-4">Yes, delete</button>
          <button type="button" onClick={() => setConfirming(false)} className="cursor-pointer text-muted underline underline-offset-4">Keep it</button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="cursor-pointer text-muted underline decoration-line underline-offset-4 hover:text-sale">Delete my account</button>
      )}
      {error && <p role="alert" className="w-full text-sale">{error}</p>}
    </div>
  );
}

export { thresholdLabel };
