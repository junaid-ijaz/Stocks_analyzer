import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { API_URL } from "./api";

/** The admin page's own session, apart from the site's Google sign-in. HttpOnly: scripts can't read it. */
export const ADMIN_COOKIE = "fv_admin";

/** A call to the API as the signed-in admin. */
export async function asAdmin(path: string, init: RequestInit = {}): Promise<Response> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  return fetch(`${API_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...(init.headers ?? {}), "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}

// Types mirror the /api/admin/* responses in backend/app/main.py.

export type Count = { name: string | null; visitors: number; views: number };

export type Overview = {
  days: number;
  /** The API's date (UTC), the range's last day. */
  today: string;
  totals: { visitors: number; sessions: number; page_views: number; returning: number; bounced: number };
  daily: { day: string; visitors: number; page_views: number }[];
  pages: Count[];
  referrers: Count[];
  sources: Count[];
  devices: Count[];
  landing: { name: string; sessions: number }[];
  counts: { users: number; alerts: number; emails_sent: number; emails_waiting: number };
  /** In the range, except push_devices, push_people, price_alerts and price_alert_people: those are as they stand now. */
  app: {
    install_prompts: number; installs: number; app_visitors: number; push_on: number; push_denied: number; push_off: number;
    push_devices: number; push_people: number; price_alerts: number; price_alert_people: number; price_alerts_sent: number;
  };
  /** The last 8 weeks, Monday to Sunday (UTC), oldest first. */
  weekly: { week: string; visitors: number; returning: number; app_visitors: number; installs: number; push_on: number; price_alerts: number }[];
  suggestions: number;
};

export type Journey = {
  session: string;
  visitor: string;
  started: string;
  ended: string;
  seconds: number;
  returning: boolean;
  device: string | null;
  /** Opened from the installed app. */
  app: boolean;
  referrer: string | null;
  source: string | null;
  steps: { at: string; path: string; title: string | null }[];
};

export type Suggestion = { id: number; key: string; name: string; website: string; times_asked: number; first_asked: string; last_asked: string };

/** An admin API call. Not signed in, or the session has ended: off to the login page. */
export async function adminGet<T>(path: string, back = "/admin"): Promise<{ data: T } | { down: true }> {
  const login = `/admin/login?next=${encodeURIComponent(back)}`;
  if (!(await cookies()).has(ADMIN_COOKIE)) redirect(login);
  let res: Response;
  try {
    res = await asAdmin(path);
  } catch {
    return { down: true };
  }
  if (res.status === 401) redirect(login);
  if (!res.ok) return { down: true };
  return { data: await res.json() };
}

/** Where to go after signing in: only somewhere on the admin page. */
export function safeNext(raw: string | string[] | undefined | null): string {
  const next = Array.isArray(raw) ? raw[0] : raw;
  return next && /^\/admin(\/[A-Za-z0-9/_?=&%-]*)?$/.test(next) && !next.startsWith("/admin/login") ? next : "/admin";
}

/** The range picker's choice, from ?days=. */
export function daysFrom(raw: string | string[] | undefined, fallback: number): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return [1, 7, 30, 90].includes(n) ? n : fallback;
}
