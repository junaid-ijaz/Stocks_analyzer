"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { suggestBrand, type Suggested } from "@/app/actions";
import { CAPS } from "./Sale";
import Sheet, { type SheetHandle } from "./Sheet";

const FIELD = "mt-1.5 w-full rounded-xl border border-line bg-canvas px-4 py-3 text-base text-ink placeholder:text-faint focus:border-ink focus:outline-none sm:text-sm";

/** "Suggest a brand": its name and website, for us to check by hand. `name` starts the form off, from a search. */
export default function SuggestBrand({ name = "", variant = "card" }: { name?: string; variant?: "card" | "link" }) {
  const sheet = useRef<SheetHandle>(null);
  const [brand, setBrand] = useState(name);
  const [url, setUrl] = useState("");
  const [trap, setTrap] = useState("");
  const [result, setResult] = useState<Suggested | null>(null);
  const [pending, start] = useTransition();

  const open = () => {
    setBrand(name || brand);
    setResult(null);
    sheet.current?.open();
  };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => setResult(await suggestBrand(brand, url, trap)));
  };
  const again = () => { setBrand(""); setUrl(""); setResult(null); };

  return (
    <>
      {variant === "link" ? (
        <button type="button" onClick={open} className="cursor-pointer text-left hover:text-canvas">Suggest a brand</button>
      ) : (
        <div className="flex flex-col items-start justify-between gap-5 rounded-2xl border border-dashed border-gold/50 bg-sand/50 p-6 sm:flex-row sm:items-center sm:p-7">
          <div>
            <div className={`${CAPS} text-gold`}>Missing a brand?</div>
            <p className="mt-2 font-display text-2xl leading-tight tracking-tight">
              {name ? <>Can&apos;t find &ldquo;{name}&rdquo;?</> : "Can't find the brand you love?"}
            </p>
            <p className="mt-1.5 text-sm text-muted">Tell us its name and website. We check every suggestion and add the ones we can read.</p>
          </div>
          <button type="button" onClick={open}
            className="shrink-0 cursor-pointer rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-colors hover:bg-sale">
            Suggest a brand
          </button>
        </div>
      )}

      <Sheet ref={sheet} title={result?.status === "added" ? "Thank you" : "Suggest a brand"}>
        {result?.status === "added" ? (
          <div className="space-y-5">
            <p className="leading-relaxed text-muted">
              We&apos;ll check <span className="text-ink">{brand}</span> by hand. If its shop lists prices we can read,
              it&apos;ll appear here with its sales.
            </p>
            <div className="flex gap-3">
              <button type="button" onClick={() => sheet.current?.close()} className="cursor-pointer rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas hover:bg-sale">Done</button>
              <button type="button" onClick={again} className="cursor-pointer rounded-full border border-line px-5 py-2.5 text-sm font-medium hover:border-ink">Suggest another</button>
            </div>
          </div>
        ) : result?.status === "listed" ? (
          <div className="space-y-5">
            <p className="leading-relaxed text-muted">Good news: we already have <span className="text-ink">{result.name}</span>.</p>
            <Link href={`/brands/${result.slug}`} onClick={() => sheet.current?.close()}
              className="inline-flex rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas hover:bg-sale">
              See the {result.name} sale →
            </Link>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <label className="block text-sm font-medium">
              Brand name
              <input required maxLength={80} value={brand} onChange={(e) => { setBrand(e.target.value); setResult(null); }} placeholder="e.g. Ivar" autoComplete="off" className={FIELD} />
            </label>
            <label className="block text-sm font-medium">
              Website or Instagram
              <input required maxLength={300} value={url} onChange={(e) => { setUrl(e.target.value); setResult(null); }} placeholder="e.g. ivarclothing.com"
                inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} className={FIELD} />
            </label>
            {/* Hidden from people and screen readers: only bots fill it in. */}
            <input aria-hidden tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} name="website" className="absolute -left-[9999px] h-px w-px opacity-0" />
            {result?.error && <p role="alert" className="text-sm text-sale">{result.error}</p>}
            <button type="submit" disabled={pending}
              className="w-full cursor-pointer rounded-full bg-ink px-6 py-3 text-sm font-medium text-canvas transition-colors hover:bg-sale disabled:cursor-wait disabled:opacity-60">
              {pending ? "Sending…" : "Send suggestion"}
            </button>
            <p className="text-xs leading-relaxed text-faint">We keep only the name and address you type, nothing about you.</p>
          </form>
        )}
      </Sheet>
    </>
  );
}
