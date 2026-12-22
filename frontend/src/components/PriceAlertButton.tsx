"use client";

import { useRef, useState, useTransition } from "react";
import { removePriceAlert, savePriceAlert } from "@/app/actions";
import { price as rs } from "@/lib/format";
import GoogleButton from "./GoogleButton";
import PushToggle from "./PushToggle";
import { CAPS } from "./Sale";
import Sheet, { type SheetHandle } from "./Sheet";

/** A round price a little under `x`: Rs 4,491 becomes Rs 4,490. */
const roundDown = (x: number) => Math.max(1, Math.floor(x / 10) * 10);

function choices(now: number) {
  return [
    { key: "any", label: "Any price drop", target: now - 1, note: `below ${rs(now)}` },
    { key: "10", label: "10% lower", target: roundDown(now * 0.9), note: "" },
    { key: "20", label: "20% lower", target: roundDown(now * 0.8), note: "" },
    { key: "30", label: "30% lower", target: roundDown(now * 0.7), note: "" },
  ].map((c) => ({ ...c, note: c.note || `${rs(c.target)} or less` }));
}

const Tag = ({ on }: { on: boolean }) => (
  <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M3.5 3.5h6l7 7a1.2 1.2 0 0 1 0 1.7l-4.3 4.3a1.2 1.2 0 0 1-1.7 0l-7-7v-6Z" /><circle cx="7" cy="7" r="1.2" fill={on ? "white" : "currentColor"} stroke="none" />
  </svg>
);

/** "Tell me when the price drops": choose a price, and we email (and notify) you when it's at or below it. */
export default function PriceAlertButton({ brand, handle, title, price, signedIn, current }: {
  brand: string;
  handle: string;
  title: string;
  price: number;
  signedIn: boolean;
  /** The price they're watching for, or null. */
  current: number | null;
}) {
  const sheet = useRef<SheetHandle>(null);
  const options = choices(price);
  const preset = options.find((o) => o.target === current)?.key ?? (current != null ? "custom" : "10");
  const [choice, setChoice] = useState(preset);
  const [custom, setCustom] = useState(current != null && preset === "custom" ? String(current) : "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const on = current != null;

  const target = choice === "custom" ? Number(custom.replace(/[^\d]/g, "")) : options.find((o) => o.key === choice)!.target;
  const valid = target > 0 && target < price;

  const save = () => start(async () => {
    const r = await savePriceAlert(brand, handle, target);
    setError(r.error ?? null);
    if (!r.error) setSaved(true);
  });
  const stop = () => start(async () => {
    const r = await removePriceAlert(brand, handle);
    setError(r.error ?? null);
    if (!r.error) sheet.current?.close();
  });

  return (
    <>
      <button type="button" onClick={() => { setChoice(preset); setError(null); setSaved(false); sheet.current?.open(); }}
        className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-5 py-3 text-sm font-medium transition-colors ${on ? "border-ink bg-sand text-ink" : "border-ink text-ink hover:bg-ink hover:text-canvas"}`}>
        <Tag on={on} />
        {on ? <>Watching <span className="text-muted">· {rs(current)}</span></> : "Alert me if the price drops"}
      </button>

      <Sheet ref={sheet} title={<>Tell me when <em className="text-sale">this piece</em> gets cheaper</>}>
        {!signedIn ? (
          <div className="space-y-5">
            <p className="leading-relaxed text-muted">
              Sign in with Google and we&apos;ll email you when {title} drops to the price you choose. We check {rs(price)} every few hours.
            </p>
            <GoogleButton />
            <p className="text-center text-xs leading-relaxed text-faint">We only use your name and email to send the alerts you ask for. <a href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</a></p>
          </div>
        ) : saved ? (
          <div className="space-y-5">
            <p className="leading-relaxed text-ink-soft">Done. We&apos;ll email you when it&apos;s <strong className="text-ink">{rs(target)} or less</strong> and in stock.</p>
            <PushToggle compact />
            <button type="button" onClick={() => sheet.current?.close()} className="w-full cursor-pointer rounded-full bg-ink py-3 text-sm font-medium text-canvas hover:opacity-90">OK</button>
          </div>
        ) : (
          <div className="space-y-6">
            <p className="text-sm text-muted">Today: <span className="text-ink tabular-nums">{rs(price)}</span></p>
            <fieldset>
              <legend className={`${CAPS} mb-3 text-faint`}>Tell me when it&apos;s</legend>
              <div className="space-y-2">
                {options.map((o) => (
                  <label key={o.key} className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors ${choice === o.key ? "border-ink bg-sand" : "border-line hover:border-ink/40"}`}>
                    <span className="flex items-center gap-3">
                      <input type="radio" name={`price-${handle}`} checked={choice === o.key} onChange={() => setChoice(o.key)} className="h-4 w-4 accent-ink" />
                      <span className="text-ink">{o.label}</span>
                    </span>
                    <span className="text-xs tabular-nums text-muted">{o.note}</span>
                  </label>
                ))}
                <label className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 transition-colors ${choice === "custom" ? "border-ink bg-sand" : "border-line hover:border-ink/40"}`}>
                  <input type="radio" name={`price-${handle}`} checked={choice === "custom"} onChange={() => setChoice("custom")} className="h-4 w-4 accent-ink" />
                  <span className="text-ink">Below</span>
                  <span className="flex flex-1 items-center rounded-lg border border-line bg-surface px-3 focus-within:border-ink">
                    <span className="text-sm text-muted">Rs</span>
                    <input inputMode="numeric" value={custom} placeholder={String(roundDown(price * 0.75))} aria-label="Your price in rupees"
                      onFocus={() => setChoice("custom")} onChange={(e) => setCustom(e.target.value)}
                      className="w-full bg-transparent px-2 py-1.5 tabular-nums outline-none" />
                  </span>
                </label>
              </div>
              {choice === "custom" && custom && !valid && <p className="mt-2 text-sm text-sale">Choose a price below today&apos;s {rs(price)}.</p>}
            </fieldset>
            {error && <p role="alert" className="text-sm text-sale">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {on ? (
                <button type="button" disabled={pending} onClick={stop}
                  className={`${CAPS} cursor-pointer text-muted underline decoration-line underline-offset-4 hover:text-sale disabled:opacity-50`}>Stop this alert</button>
              ) : <span />}
              <button type="button" disabled={pending || !valid} onClick={save}
                className="cursor-pointer rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40">
                {pending ? "Saving…" : on ? "Save" : "Turn on alert"}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-faint">One email when it reaches your price, and again only if it drops further. Stop it from any email, or from your alerts page.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
