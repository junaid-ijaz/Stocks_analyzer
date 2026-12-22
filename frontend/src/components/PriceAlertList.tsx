"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { removePriceAlert } from "@/app/actions";
import { price as rs } from "@/lib/format";
import type { PriceAlert } from "@/lib/session";
import { CAPS } from "./Sale";

/** The pieces you watch: each one's price now against the price you asked for, and a way to stop it. */
export default function PriceAlertList({ alerts }: { alerts: PriceAlert[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!alerts.length) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-8 text-muted">
        You&apos;re not watching any pieces yet. On any product page, tap <span className="text-ink">Alert me if the price drops</span>.
      </p>
    );
  }
  return (
    <div className={pending ? "opacity-70" : ""}>
      <ul className="divide-y divide-line border-y border-line">
        {alerts.map((a) => {
          const reached = a.available && !a.gone && a.price <= a.target;
          return (
            <li key={`${a.brand}/${a.handle}`} className="flex items-center gap-4 py-4">
              <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-sand">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {a.image && <img src={a.image} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <Link href={`/p/${a.brand}/${encodeURIComponent(a.handle)}`} className="line-clamp-2 text-ink hover:text-sale">{a.title}</Link>
                <p className="mt-1 text-sm text-muted">
                  {a.brand_name} · now <span className={reached ? "text-sale" : "text-ink"}>{rs(a.price)}</span>
                  {" "}· watching for {rs(a.target)}
                  {a.gone ? " · no longer in the shop" : !a.available ? " · sold out" : reached ? " · at your price" : ""}
                </p>
              </div>
              <button type="button" onClick={() => start(async () => setError((await removePriceAlert(a.brand, a.handle)).error ?? null))}
                aria-label={`Stop watching ${a.title}`}
                className={`${CAPS} shrink-0 cursor-pointer text-muted underline decoration-line underline-offset-4 hover:text-sale`}>
                Stop
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-3 text-sm text-sale">{error}</p>}
    </div>
  );
}
