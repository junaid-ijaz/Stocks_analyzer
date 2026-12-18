"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ADS_ON, currentChoice, inEurope, onChoiceChange, onOpenRequest, openCookieSettings, saveChoice, savedChoice, type Choice } from "@/lib/consent";
import { CAPS } from "./Sale";

/** Ask in Europe and the UK until they choose. Once ads are on, Google's certified banner asks there instead. */
const needsAsking = () => !ADS_ON && inEurope() && savedChoice() === null;

function Toggle({ label, note, on, onChange, locked = false }: { label: string; note: string; on: boolean; onChange?: (v: boolean) => void; locked?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-3 ${locked ? "" : "cursor-pointer"}`}>
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{note}</span>
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" role="switch" checked={on} disabled={locked} onChange={(e) => onChange?.(e.target.checked)} className="peer sr-only" />
        <span aria-hidden className={`h-6 w-10 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${on ? "bg-ink" : "bg-line"} ${locked ? "opacity-50" : ""}`} />
        <span aria-hidden className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-surface shadow transition-transform ${on ? "translate-x-4" : ""}`} />
      </span>
    </label>
  );
}

/**
 * The cookie banner: a card in the corner, never in the way of the page. "Accept" and "Reject" are equal
 * buttons, side by side, as the law asks. "Cookie settings" in the footer opens it again for anyone.
 */
export default function ConsentBanner() {
  const asking = useSyncExternalStore(onChoiceChange, needsAsking, () => false);
  const [opened, setOpened] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [draft, setDraft] = useState<Choice>({ analytics: false, ads: false });

  useEffect(() => onOpenRequest(() => {
    setDraft(currentChoice());
    setChoosing(true);
    setOpened(true);
  }), []);

  if (!asking && !opened) return null;
  const decide = (c: Choice) => { saveChoice(c); setOpened(false); setChoosing(false); };
  const uses = ADS_ON ? "count visits and show ads" : "count visits";

  return (
    <div role="dialog" aria-labelledby="consent-title" aria-live="polite"
      className="rise fixed inset-x-3 bottom-3 z-50 rounded-2xl border border-line bg-surface p-5 text-ink shadow-[0_30px_80px_-30px_rgba(28,25,23,0.55)] sm:inset-x-auto sm:bottom-5 sm:left-5 sm:w-[26rem] sm:p-6">
      {/* Opened from "Cookie settings": closing keeps the choice they had. The first ask has no close: they choose. */}
      {opened && !asking && (
        <button type="button" onClick={() => { setOpened(false); setChoosing(false); }} aria-label="Close"
          className="absolute right-3 top-3 grid h-9 w-9 cursor-pointer place-items-center rounded-full text-muted hover:bg-sand hover:text-ink">
          <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m5.5 5.5 9 9m0-9-9 9" /></svg>
        </button>
      )}
      <div className={`${CAPS} text-gold`}>Cookies</div>
      <h2 id="consent-title" className="mt-2 font-display text-xl leading-tight tracking-tight">
        {choosing ? "Choose your cookies" : "Is it all right if we use cookies?"}
      </h2>

      {choosing ? (
        <div className="mt-4 space-y-2.5">
          <Toggle locked on label="Needed" note="Keeps you signed in, and remembers this choice. Always on." />
          <Toggle on={draft.analytics} onChange={(analytics) => setDraft({ ...draft, analytics })}
            label="Counting visits" note="Google Analytics: which pages people read, so we know what's useful." />
          {ADS_ON && (
            <Toggle on={draft.ads} onChange={(ads) => setDraft({ ...draft, ads })}
              label="Ads" note="Google shows ads that pay for the site. Off: you still see ads, but not picked for you." />
          )}
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button type="button" onClick={() => decide({ analytics: false, ads: false })}
              className="cursor-pointer rounded-full border border-ink px-4 py-2.5 text-sm font-medium hover:bg-sand">Reject all</button>
            <button type="button" onClick={() => decide(draft)}
              className="cursor-pointer rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-canvas hover:bg-sale">Save choices</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            We&apos;d like to use cookies to {uses}. The site works the same if you say no.{" "}
            <Link href="/privacy" className="text-ink underline decoration-gold underline-offset-4">Privacy policy</Link>
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => decide({ analytics: false, ads: false })}
              className="cursor-pointer rounded-full border border-ink px-4 py-2.5 text-sm font-medium hover:bg-sand">Reject</button>
            <button type="button" onClick={() => decide({ analytics: true, ads: true })}
              className="cursor-pointer rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-canvas hover:bg-sale">Accept</button>
          </div>
          <button type="button" onClick={() => { setDraft(currentChoice()); setChoosing(true); }}
            className="mt-3 w-full cursor-pointer text-center text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink">
            Choose which
          </button>
        </>
      )}
    </div>
  );
}

/** "Cookie settings", for the footer: open the banner again to change your mind. */
export function CookieSettingsLink({ inText = false }: { inText?: boolean }) {
  return (
    <button type="button" onClick={openCookieSettings}
      className={inText ? "cursor-pointer text-ink underline decoration-gold underline-offset-4 hover:text-sale" : "cursor-pointer text-left hover:text-canvas"}>
      Cookie settings
    </button>
  );
}
