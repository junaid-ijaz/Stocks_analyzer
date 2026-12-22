"use client";

import { useEffect, useState, useTransition } from "react";
import { forgetPush, savePush, testPush, type PushSub } from "@/app/actions";
import { currentPush, needsInstallForPush, pushSupported, subscribePush, track } from "@/lib/pwa";
import InstallButton from "./InstallButton";

type State = "loading" | "off-server" | "unsupported" | "install-first" | "blocked" | "off" | "on";

/** Notifications on this device: turn them on or off, or see why they can't be. For signed-in people only. */
export default function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      if (needsInstallForPush()) return setState("install-first");
      if (!pushSupported()) return setState("unsupported");
      const k = await fetch("/api/push/key").then((r) => r.json()).then((b) => b.key as string | null).catch(() => null);
      if (!k) return setState("off-server");
      setKey(k);
      if (Notification.permission === "denied") return setState("blocked");
      setState((await currentPush()) ? "on" : "off");
    })();
  }, []);

  const turnOn = () => start(async () => {
    setError(null);
    try {
      const sub = await subscribePush(key!);
      if (!sub) return setState(Notification.permission === "denied" ? "blocked" : "off");
      const r = await savePush(sub.toJSON() as PushSub);
      if (r.error) { await sub.unsubscribe(); return setError(r.error); }
      setState("on");
    } catch {
      setError("This browser couldn't turn on notifications.");
    }
  });

  const turnOff = () => start(async () => {
    setError(null);
    const sub = await currentPush();
    if (sub) { await forgetPush(sub.endpoint); await sub.unsubscribe(); }
    track("push_off");
    setState("off");
  });

  const box = compact ? "text-sm" : "rounded-2xl border border-line bg-surface p-5 sm:p-6";
  const button = "cursor-pointer rounded-full px-5 py-2.5 text-sm font-medium transition-opacity disabled:opacity-50";
  if (state === "loading" || state === "off-server") return null;
  if (compact && state === "unsupported") return null;

  return (
    <div className={box}>
      {!compact && <h2 className="font-display text-xl">Notifications on this device</h2>}
      {state === "unsupported" && <p className="mt-2 text-sm text-muted">This browser can&apos;t show notifications. We&apos;ll still email you.</p>}
      {state === "install-first" && (
        <div className={compact ? "" : "mt-2"}>
          <p className="text-sm leading-relaxed text-muted">On iPhone, add Fairlight to your home screen first, then open it from there to turn on notifications.</p>
          <div className="mt-3"><InstallButton label="Show me how" /></div>
        </div>
      )}
      {state === "blocked" && <p className={`${compact ? "" : "mt-2"} text-sm leading-relaxed text-muted`}>Notifications are blocked for this site. To get them, allow them in your browser&apos;s site settings, then come back.</p>}
      {state === "off" && (
        <div className={`${compact ? "" : "mt-2"} flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm leading-relaxed text-muted">{compact ? "Also get it as a notification on this device?" : "Get sale and price drop alerts here as well as by email."}</p>
          <button type="button" disabled={pending} onClick={turnOn} className={`${button} bg-ink text-canvas hover:opacity-90`}>
            {pending ? "Turning on…" : "Turn on notifications"}
          </button>
        </div>
      )}
      {state === "on" && (
        <div className={`${compact ? "" : "mt-2"} flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm text-ink-soft"><span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-full bg-gold" />On for this device.</p>
          {!compact && (
            <div className="flex gap-2">
              <button type="button" disabled={pending} className={`${button} border border-line hover:border-ink`}
                onClick={() => start(async () => { const r = await testPush(); setNote(r.error ?? "Sent: it should arrive in a few seconds."); })}>Send a test</button>
              <button type="button" disabled={pending} onClick={turnOff} className={`${button} text-muted underline underline-offset-4 hover:text-sale`}>Turn off</button>
            </div>
          )}
        </div>
      )}
      {note && <p className="mt-3 text-sm text-muted">{note}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-sale">{error}</p>}
    </div>
  );
}
