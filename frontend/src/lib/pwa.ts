"use client";

/**
 * The installed app and push notifications, in the browser. The service worker (public/sw.js) shows
 * notifications; the install prompt is Android's own (Chrome hands it to us to show at the right moment)
 * and, on iPhone, our own steps for "Add to Home Screen", which Safari has no prompt for.
 */

import { standalone, visitorId } from "@/components/Track";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let installPrompt: InstallPrompt | null = null;
const CHANGED = "fv-pwa-changed";
const changed = () => window.dispatchEvent(new Event(CHANGED));

/** For useSyncExternalStore: re-read when the install prompt arrives or is used. */
export function onPwaChange(fn: () => void) {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}

export const canPromptInstall = () => installPrompt !== null;

export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1); // iPads say they're Macs
}

/** On iPhone, notifications work only in the installed app (iOS 16.4 and later). */
export const needsInstallForPush = () => isIos() && !standalone();

export { standalone };

/** Once per page load: the service worker, the install prompt, and the "installed" signal. */
export function setUpPwa() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we offer it with our own button, not Chrome's bar
    installPrompt = e as InstallPrompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    track("installed");
    changed();
  });
}

/** Show Android's install prompt. True if they said yes. */
export async function promptInstall(): Promise<boolean> {
  if (!installPrompt) return false;
  track("install_prompt");
  const p = installPrompt;
  installPrompt = null;
  changed();
  await p.prompt();
  return (await p.userChoice).outcome === "accepted";
}

export type AppEvent = "install_prompt" | "installed" | "push_on" | "push_off" | "push_denied";

/** Count an install or a notification choice for the admin page, under the visitor's cookie choice. */
export function track(kind: AppEvent) {
  const visitor = visitorId();
  if (!visitor) return;
  const body = JSON.stringify({ visitor, kind });
  if (!navigator.sendBeacon?.("/api/track/event", new Blob([body], { type: "application/json" }))) {
    fetch("/api/track/event", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  }
}

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function currentPush(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Ask for permission and subscribe this device. Null when they said no or it couldn't be done. */
export async function subscribePush(publicKey: string): Promise<PushSubscription | null> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    if (permission === "denied") track("push_denied");
    return null;
  }
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  track("push_on");
  return sub;
}
