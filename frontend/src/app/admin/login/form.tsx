"use client";

import { useState, useTransition } from "react";
import { adminLogIn } from "../actions";

const FIELD = "mt-1.5 w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-ink outline-none transition-colors focus:border-ink";

export default function LoginForm({ next }: { next: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(async () => {
          const r = await adminLogIn(String(data.get("username") ?? ""), String(data.get("password") ?? ""), next);
          setError(r?.error ?? null); // on success it moves on to the admin page instead
        });
      }}
      className="space-y-5 rounded-3xl border border-line bg-surface p-6 sm:p-8">
      <label className="block text-sm">
        Username
        <input name="username" autoComplete="username" required autoFocus className={FIELD} />
      </label>
      <label className="block text-sm">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={FIELD} />
      </label>
      {error && <p role="alert" className="text-sm text-sale">{error}</p>}
      <button type="submit" disabled={pending}
        className="w-full cursor-pointer rounded-full bg-ink py-3 text-sm font-medium text-canvas transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-50">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
