"use client";

import { useRef, useState, useTransition } from "react";
import { removeAlert, saveAlert } from "@/app/actions";
import GoogleButton from "./GoogleButton";
import { CAPS } from "./Sale";
import Sheet, { type SheetHandle } from "./Sheet";

export const THRESHOLDS = [
  { off: 0, label: "Any sale", note: "As soon as a sale starts" },
  { off: 20, label: "20% off or more", note: "" },
  { off: 30, label: "30% off or more", note: "" },
  { off: 40, label: "40% off or more", note: "" },
  { off: 50, label: "50% off or more", note: "Only the big ones" },
];

export const thresholdLabel = (off: number) => (off ? `${off}%+ off` : "Any sale");

const Bell = ({ on }: { on: boolean }) => (
  <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5c0 3.6-1.5 5-1.5 5h12s-1.5-1.4-1.5-5A4.5 4.5 0 0 0 10 3Z" /><path d="M8.3 15.5a1.8 1.8 0 0 0 3.4 0" strokeLinecap="round" />
  </svg>
);

/** "Alert me": choose how big a sale must be for us to email you. Asks you to sign in first. */
export default function AlertButton({ slug, name, signedIn, current, variant = "solid" }: {
  slug: string;
  name: string;
  signedIn: boolean;
  /** Their alert's threshold for this brand, or null if they don't follow it. */
  current: number | null;
  variant?: "solid" | "quiet";
}) {
  const sheet = useRef<SheetHandle>(null);
  const [choice, setChoice] = useState(current ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const on = current != null;

  const run = (fn: () => Promise<{ error?: string }>) => start(async () => {
    const res = await fn();
    setError(res.error ?? null);
    if (!res.error) sheet.current?.close();
  });

  const look = variant === "quiet"
    ? `rounded-full border px-4 py-2 text-sm ${on ? "border-ink bg-sand text-ink" : "border-line bg-surface text-ink-soft hover:border-ink/40"}`
    : `rounded-full border px-6 py-3.5 text-sm font-medium ${on ? "border-ink bg-sand text-ink" : "border-ink text-ink hover:bg-ink hover:text-canvas"}`;

  return (
    <>
      <button type="button" onClick={() => { setChoice(current ?? 0); setError(null); sheet.current?.open(); }}
        className={`inline-flex cursor-pointer items-center gap-2 transition-colors ${look}`}>
        <Bell on={on} />
        {on ? <>Alert on <span className="text-muted">· {thresholdLabel(current)}</span></> : "Alert me"}
      </button>

      <Sheet ref={sheet} title={signedIn ? <>Tell me when <em className="text-sale">{name}</em> has a sale</> : <>Get an email when <em className="text-sale">{name}</em> has a sale</>}>
        {!signedIn ? (
          <div className="space-y-5">
            <p className="leading-relaxed text-muted">Sign in with Google and we&apos;ll email you once when we see a sale start, with its best deals. No other emails.</p>
            <GoogleButton />
            <p className="text-center text-xs leading-relaxed text-faint">We only use your name and email to send the alerts you ask for. <a href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</a></p>
          </div>
        ) : (
          <div className="space-y-6">
            <fieldset>
              <legend className={`${CAPS} mb-3 text-faint`}>Email me for</legend>
              <div className="space-y-2">
                {THRESHOLDS.map((t) => (
                  <label key={t.off} className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors ${choice === t.off ? "border-ink bg-sand" : "border-line hover:border-ink/40"}`}>
                    <span className="flex items-center gap-3">
                      <input type="radio" name={`alert-${slug}`} checked={choice === t.off} onChange={() => setChoice(t.off)} className="h-4 w-4 accent-ink" />
                      <span className="text-ink">{t.label}</span>
                    </span>
                    {t.note && <span className="text-xs text-muted">{t.note}</span>}
                  </label>
                ))}
              </div>
            </fieldset>
            {error && <p role="alert" className="text-sm text-sale">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {on ? (
                <button type="button" disabled={pending} onClick={() => run(() => removeAlert(slug))}
                  className={`${CAPS} cursor-pointer text-muted underline decoration-line underline-offset-4 hover:text-sale disabled:opacity-50`}>Stop this alert</button>
              ) : <span />}
              <button type="button" disabled={pending} onClick={() => run(() => saveAlert(slug, choice))}
                className="cursor-pointer rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-50">
                {pending ? "Saving…" : on ? "Save" : "Turn on alert"}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-faint">One email per sale. You can stop it from any email, or from your account.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
