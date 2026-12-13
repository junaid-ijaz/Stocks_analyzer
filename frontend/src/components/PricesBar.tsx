"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { Group, PricesStatus } from "@/lib/api";

/**
 * Says how fresh the prices are, lets people fetch the latest, and shows each step while it happens:
 * getting prices from PSX, then working the analysis out again, then done (or what went wrong).
 *
 * The server sends the stored prices at once and, if they are a few minutes old, fetches newer
 * ones in the background (updating: true). The server tells this page over a live connection
 * (server-sent events) as soon as new prices are ready, with the page already worked out for them;
 * if that connection can't be made, it asks every few seconds instead.
 */

type Step =
  | { kind: "idle" }
  | { kind: "fetching"; asked: boolean } // asked: the user pressed the button (else a background update)
  | { kind: "analysing" }
  | { kind: "done" }
  | { kind: "error"; message: string };

const POLL_MS = 2000;
const GIVE_UP_MS = 45_000; // a background update taking longer than this has surely failed; stop waiting
const DONE_SHOWN_MS = 4000;

export default function PricesBar({ group, initial }: { group: Group; initial: PricesStatus }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [step, setStep] = useState<Step>(initial.updating ? { kind: "fetching", asked: false } : { kind: "idle" });
  const [analysing, startAnalysing] = useTransition();
  const [wait, setWait] = useState(initial.refresh_in_seconds);
  const now = useNow();
  const shownAsOf = useRef(initial.as_of);

  // New prices are in: have the server work the page out again with them.
  const showNewPrices = useCallback((next: PricesStatus) => {
    setStatus(next);
    setWait(next.refresh_in_seconds);
    shownAsOf.current = next.as_of;
    setStep({ kind: "analysing" });
    startAnalysing(() => router.refresh());
  }, [router]);

  // Once the refreshed page has arrived, the analysis step is done.
  const shown: Step = step.kind === "analysing" && !analysing ? { kind: "done" } : step;

  // "Up to date" stays a few seconds, then gives way to the plain line.
  useEffect(() => {
    if (shown.kind !== "done") return;
    const id = setTimeout(() => setStep({ kind: "idle" }), DONE_SHOWN_MS);
    return () => clearTimeout(id);
  }, [shown.kind]);

  // Live connection: the server says when new prices are ready (and on connecting, how things stand).
  const [live, setLive] = useState(false);
  useEffect(() => {
    const source = new EventSource(`/api/market/stream?group=${group}`);
    source.onopen = () => setLive(true);
    source.onerror = () => setLive(false); // the browser reconnects by itself; meanwhile polling takes over
    source.addEventListener("prices", (e) => {
      const next: PricesStatus = JSON.parse((e as MessageEvent<string>).data);
      if (next.as_of && next.as_of !== shownAsOf.current) return showNewPrices(next);
      setStatus(next);
      setStep((s) => {
        if (s.kind === "idle" && next.updating) return { kind: "fetching", asked: false };
        if (s.kind === "fetching" && !s.asked && !next.updating) return { kind: "idle" }; // nothing newer, or PSX failed
        return s;
      });
    });
    return () => source.close();
  }, [group, showNewPrices]);

  // A background update is under way and there's no live connection: ask every few seconds.
  const waiting = step.kind === "fetching" && !step.asked && !live;
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    let stopped = false;
    const id = setInterval(async () => {
      if (Date.now() - started > GIVE_UP_MS) return finish({ kind: "idle" });
      try {
        const res = await fetch("/api/market/prices", { cache: "no-store" });
        if (!res.ok || stopped) return;
        const next: PricesStatus = await res.json();
        if (next.as_of !== shownAsOf.current) {
          clearInterval(id);
          if (!stopped) showNewPrices(next);
        } else if (!next.updating) {
          finish({ kind: "idle" }); // PSX had nothing newer, or couldn't be reached: the stored prices stand
        }
      } catch {
        // Offline for a moment: try again on the next tick, until GIVE_UP_MS.
      }
    }, POLL_MS);
    function finish(s: Step) {
      clearInterval(id);
      if (!stopped) setStep(s);
    }
    return () => { stopped = true; clearInterval(id); };
  }, [waiting, group, showNewPrices]);

  // Counts down to when the button can be used again.
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function refresh() {
    setStep({ kind: "fetching", asked: true });
    try {
      const res = await fetch("/api/market/prices", { method: "POST", cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setStep({ kind: "error", message: res.status === 502 ? "PSX isn't answering right now." : (body.detail ?? `Something went wrong (error ${res.status}).`) });
        return;
      }
      const next: PricesStatus & { fetched: boolean } = await res.json();
      if (next.as_of !== shownAsOf.current) return showNewPrices(next);
      setStatus(next);
      setWait(next.refresh_in_seconds);
      // Unless the live connection brought these prices first and the page is already being redone.
      setStep((s) => (s.kind === "fetching" ? { kind: "done" } : s));
    } catch {
      setStep({ kind: "error", message: "You seem to be offline." });
    }
  }

  const busy = shown.kind === "fetching" || shown.kind === "analysing";
  const age = status.as_of && now ? ago(now - Date.parse(status.as_of)) : null;

  return (
    <div className="relative overflow-hidden rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm">
      {busy && (
        <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-emerald-100" aria-hidden>
          <div className="progress-slide h-full rounded-full bg-emerald-500" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2" aria-live="polite">
          <Dot step={shown} closed={status.market_closed} />
          <span className="min-w-0">
            <Message step={shown} status={status} age={age} />
          </span>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={busy || wait > 0}
          title={wait > 0 ? `Prices were fetched under a minute ago. You can ask again in ${wait}s.` : "Get the latest prices from PSX"}
          className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-default disabled:opacity-60"
        >
          <svg aria-hidden viewBox="0 0 24 24" className={`h-4 w-4 ${busy ? "motion-safe:animate-spin" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" /></svg>
          {busy ? "Refreshing…" : wait > 0 ? `Refresh in ${wait}s` : shown.kind === "error" ? "Try again" : "Refresh prices"}
        </button>
      </div>
    </div>
  );
}

function Message({ step, status, age }: { step: Step; status: PricesStatus; age: string | null }) {
  const when = status.as_of ? <>from <b className="font-medium tabular-nums">{clock(status.as_of)}</b>{age && <span className="text-zinc-500"> ({age})</span>}</> : null;
  switch (step.kind) {
    case "fetching":
      return <>Getting the latest prices from PSX<span className="text-zinc-500">{step.asked ? "…" : <>. Showing prices {when} meanwhile.</>}</span></>;
    case "analysing":
      return <>New prices in. Working out fair values and scores again…</>;
    case "done":
      return <>Up to date. Prices {when}.</>;
    case "error":
      return <><span className="text-rose-700">{step.message}</span> <span className="text-zinc-500">Showing prices {when ?? "we have"}.</span></>;
    default:
      if (!status.as_of) return <>Prices from PSX.</>;
      return <>Prices {when}{status.market_closed && <span className="text-zinc-500"> · Market closed, so these are the latest.</span>}</>;
  }
}

function Dot({ step, closed }: { step: Step; closed: boolean }) {
  const color = step.kind === "error" ? "bg-rose-500" : step.kind === "fetching" || step.kind === "analysing" ? "bg-amber-400 motion-safe:animate-pulse" : closed ? "bg-zinc-400" : "bg-emerald-500";
  return <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${color}`} />;
}

/** "Sun 6:28 pm", Pakistan time: the same on the server and in the browser. */
function clock(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" });
}

function ago(ms: number) {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

/** The time, refreshed every 30s. Null until mounted, so server and browser render the same. */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, []);
  return now;
}
