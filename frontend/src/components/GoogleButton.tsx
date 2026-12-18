"use client";

import { useState, useTransition } from "react";
import { signInWithGoogle } from "@/app/actions";

/** Google's "G", in its own colours. */
const G = () => (
  <svg aria-hidden viewBox="0 0 48 48" className="h-5 w-5">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

/** "Continue with Google": Google's sign-in window (through Firebase) gives a token our server checks. */
export default function GoogleButton({ text = "continue_with" }: { text?: "signin_with" | "continue_with" }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const go = () => start(async () => {
    setError(null);
    let token: string;
    try {
      const { googleToken } = await import("@/lib/firebase"); // loaded only when someone signs in
      token = await googleToken();
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
      setError(code === "auth/popup-blocked" ? "Your browser blocked Google's sign-in window. Allow pop-ups for this site and try again."
        : code === "auth/unauthorized-domain" ? "Sign-in isn't allowed on this address yet."
        : "Google sign-in didn't finish. Please try again.");
      return;
    }
    const res = await signInWithGoogle(token);
    if (res.error) setError(res.error);
  });

  return (
    <div className="flex flex-col items-center gap-3">
      <button type="button" onClick={go} disabled={pending}
        className="inline-flex w-full max-w-72 cursor-pointer items-center justify-center gap-3 rounded-full border border-line bg-surface px-6 py-3 text-[0.95rem] font-medium text-ink shadow-[0_1px_2px_rgba(28,25,23,0.06)] transition-colors hover:border-ink/40 hover:bg-canvas disabled:cursor-wait disabled:opacity-60">
        <G />
        {pending ? "Signing you in…" : text === "signin_with" ? "Sign in with Google" : "Continue with Google"}
      </button>
      {error && <p role="alert" className="text-center text-sm text-sale">{error}</p>}
    </div>
  );
}
