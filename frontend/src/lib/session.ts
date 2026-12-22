import { cookies } from "next/headers";
import { API_URL, type Product } from "./api";

/** The session token lives in this HttpOnly cookie: scripts on the page can't read it. */
export const SESSION_COOKIE = "fv_session";

export type User = { id: number; email: string; name: string | null; picture: string | null };
export type Alert = { slug: string; min_off: number; created_at: string };
/** A piece someone watches, as it is now, with the price they asked to hear about. */
export type PriceAlert = Product & { target: number; alert_created_at: string; alert_sent_at: string | null };
/** push_devices: how many of their devices have notifications on. */
export type Me = { user: User; alerts: Alert[]; price_alerts: PriceAlert[]; push_devices: number };

/** A call to the API as the signed-in person. */
export async function asUser(path: string, init: RequestInit = {}): Promise<Response> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return fetch(`${API_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...(init.headers ?? {}), "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}

/** Who's signed in, and their alerts. Null when no one is, or the API can't be reached. */
export async function getMe(): Promise<Me | null> {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  try {
    const res = await asUser("/api/me");
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
