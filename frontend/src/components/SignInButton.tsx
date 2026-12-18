"use client";

import { useRef } from "react";
import GoogleButton from "./GoogleButton";
import Sheet, { type SheetHandle } from "./Sheet";

/** The header's "Sign in": opens Google's button in a card. */
export default function SignInButton() {
  const sheet = useRef<SheetHandle>(null);
  return (
    <>
      <button type="button" onClick={() => sheet.current?.open()}
        className="cursor-pointer rounded-full border border-line px-4 py-1.5 text-[0.8rem] font-medium uppercase tracking-[0.12em] text-ink transition-colors hover:border-ink">
        Sign in
      </button>
      <Sheet ref={sheet} title="Sign in to get sale alerts">
        <div className="space-y-5">
          <p className="leading-relaxed text-muted">Follow the brands you love and we&apos;ll email you when they go on sale, with the best deals.</p>
          <GoogleButton text="signin_with" />
          <p className="text-center text-xs leading-relaxed text-faint">We only use your name and email to send the alerts you ask for. <a href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</a></p>
        </div>
      </Sheet>
    </>
  );
}
