"use client";

import { createContext, use, useCallback, useEffect, useRef, useState } from "react";
import type { Alert, Me } from "@/lib/api";
import Modal from "./Modal";

type Account = {
  me: Me | null; // null until loaded
  signIn: (why?: string) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  toggleWatch: (symbol: string) => Promise<void>;
  addAlert: (symbol: string, target: number) => Promise<string | null>; // an error to show, or null
  removeAlert: (id: number) => Promise<void>;
  saveHolding: (symbol: string, shares: number, cost: number | null) => Promise<string | null>; // an error to show, or null
  removeHolding: (symbol: string) => Promise<void>;
  markSeen: () => Promise<void>;
  setEmailAlerts: (on: boolean) => Promise<void>;
};

const Context = createContext<Account | null>(null);

export function useAccount(): Account {
  const a = use(Context);
  if (!a) throw new Error("useAccount needs AccountProvider");
  return a;
}

const POLL_MS = 60_000;

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(path, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
}

async function problem(res: Response): Promise<string> {
  const detail: unknown = (await res.json().catch(() => ({}))).detail;
  return typeof detail === "string" ? detail : "Something went wrong. Please try again.";
}

export default function AccountProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null); // why we're asking them to sign in
  const version = useRef(0); // so a slow refresh can't undo a newer change

  const refresh = useCallback(async () => {
    const v = ++version.current;
    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      if (!res.ok) return;
      const next: Me = await res.json();
      if (v === version.current) setMe(next);
    } catch {} // offline: keep what we have
  }, []);

  const signedIn = Boolean(me?.user);
  useEffect(() => {
    const first = setTimeout(refresh);
    return () => clearTimeout(first);
  }, [refresh]);

  // While signed in, look for new alerts.
  useEffect(() => {
    if (!signedIn) return;
    const look = () => document.visibilityState === "visible" && refresh();
    const id = setInterval(look, POLL_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", look);
    };
  }, [signedIn, refresh]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(id);
  }, [notice]);

  /** Show the change at once, then save it; put things right if saving fails. */
  async function change(update: (m: Me) => Me, method: string, path: string, body?: unknown): Promise<boolean> {
    version.current++;
    setMe((m) => m && update(m));
    let ok = false;
    try {
      const res = await send(method, path, body);
      ok = res.ok;
      if (res.status === 401) setAsking("Your session has ended. Please sign in again.");
      else if (!ok) setNotice(await problem(res));
    } catch {
      setNotice("Couldn't save that. Check your connection.");
    }
    await refresh();
    return ok;
  }

  /** Save from a form, which shows the error itself. */
  async function save(method: string, path: string, body: unknown): Promise<string | null> {
    try {
      const res = await send(method, path, body);
      if (!res.ok) return res.status === 401 ? "Your session has ended. Please sign in again." : await problem(res);
    } catch {
      return "Couldn't save that. Check your connection.";
    }
    await refresh();
    return null;
  }

  const signIn = (why = "Sign in to use your watchlist and price alerts.") => setAsking(why);

  const account: Account = {
    me,
    signIn,
    async signOut() {
      await send("POST", "/api/auth/logout").catch(() => null);
      await refresh();
    },
    async deleteAccount() {
      if (await change((m) => m, "DELETE", "/api/me")) setNotice("Your account has been deleted.");
    },
    async toggleWatch(symbol) {
      if (!me?.user) return signIn("Sign in to save companies to your watchlist.");
      const on = me.watchlist.includes(symbol);
      await change((m) => ({ ...m, watchlist: on ? m.watchlist.filter((s) => s !== symbol) : [symbol, ...m.watchlist] }), on ? "DELETE" : "PUT", `/api/watchlist/${symbol}`);
    },
    addAlert: (symbol, target) => save("POST", "/api/alerts", { symbol, target }),
    saveHolding: (symbol, shares, cost) => save("PUT", `/api/portfolio/${symbol}`, { shares, cost }),
    async removeHolding(symbol) {
      await change((m) => ({ ...m, holdings: Object.fromEntries(Object.entries(m.holdings).filter(([s]) => s !== symbol)) }), "DELETE", `/api/portfolio/${symbol}`);
    },
    async removeAlert(id) {
      await change((m) => ({ ...m, alerts: m.alerts.filter((a) => a.id !== id) }), "DELETE", `/api/alerts/${id}`);
    },
    async markSeen() {
      if (me?.alerts.some(isNew)) await change((m) => ({ ...m, alerts: m.alerts.map((a) => (a.triggered_at ? { ...a, seen: true } : a)) }), "POST", "/api/alerts/seen");
    },
    async setEmailAlerts(on) {
      await change((m) => ({ ...m, user: m.user && { ...m.user, email_alerts: on } }), "PATCH", "/api/me", { email_alerts: on });
    },
  };

  return (
    <Context value={account}>
      {children}
      <Modal open={asking !== null} onClose={() => setAsking(null)} title="Sign in">
        <p className="text-sm text-zinc-600">{asking}</p>
        <GoogleButton onDone={async () => { await refresh(); setAsking(null); }} />
        <p className="mt-4 text-xs text-zinc-500">We use only your name and email. We can&apos;t read your Gmail, and we never see your password.</p>
      </Modal>
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-30 flex justify-center">
        {notice && <p className="rounded-lg bg-zinc-900 px-4 py-2.5 text-sm text-white shadow-lg">{notice}</p>}
      </div>
    </Context>
  );
}

export const isNew = (a: Alert) => a.triggered_at !== null && !a.seen;

const QUIET = ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"]; // they changed their mind
const ERRORS: Record<string, string> = {
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site, then try again.",
  "auth/network-request-failed": "We couldn't reach Google. Check your connection.",
  "auth/unauthorized-domain": "This web address isn't allowed to sign in yet. If you're on your own computer, use localhost:3000.",
};

function GoogleButton({ onDone }: { onDone: () => Promise<void> }) {
  // Loaded before the click: browsers block pop-ups that open after a wait.
  const [firebase, setFirebase] = useState<typeof import("@/lib/firebase") | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("@/lib/firebase").then((m) => !cancelled && setFirebase(m), () => !cancelled && setError("Sign-in couldn't load. Check your connection and reload the page."));
    return () => {
      cancelled = true;
    };
  }, []);

  async function go() {
    if (!firebase || busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await firebase.googleToken();
      const res = await send("POST", "/api/auth/login", { token });
      if (res.ok) await onDone();
      else setError(await problem(res));
    } catch (err) {
      const code = (err as { code?: string }).code ?? "";
      if (!QUIET.includes(code)) setError(ERRORS[code] ?? "Sign-in didn't work. Please try again.");
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" onClick={go} disabled={!firebase || busy} className="mt-5 flex w-full cursor-pointer items-center justify-center gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium hover:bg-zinc-50 disabled:cursor-default disabled:opacity-60">
        <GoogleLogo /> {busy ? "Waiting for Google…" : "Continue with Google"}
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </>
  );
}

function GoogleLogo() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="h-5 w-5">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" />
      <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
