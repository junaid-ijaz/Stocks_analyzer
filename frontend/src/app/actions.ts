"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { API_URL } from "@/lib/api";
import { SESSION_COOKIE, asUser } from "@/lib/session";

type Result = { error?: string };

async function failure(res: Response, fallback: string): Promise<Result> {
  const body = await res.json().catch(() => ({}));
  return { error: typeof body.detail === "string" ? body.detail : fallback };
}

/** Google's button hands us a signed token: the API checks it and starts a session, kept in a cookie. */
export async function signInWithGoogle(credential: string): Promise<Result> {
  try {
    const res = await fetch(`${API_URL}/api/auth/google`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential }), cache: "no-store",
    });
    if (!res.ok) return failure(res, "We couldn't sign you in. Please try again.");
    const { token, max_age } = await res.json();
    (await cookies()).set(SESSION_COOKIE, token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: max_age,
    });
  } catch {
    return { error: "We couldn't reach the server. Please try again in a minute." };
  }
  refresh();
  return {};
}

export async function signOut(): Promise<void> {
  await asUser("/api/auth/logout", { method: "POST" }).catch(() => null);
  (await cookies()).delete(SESSION_COOKIE);
  refresh();
}

export async function deleteAccount(): Promise<Result> {
  const res = await asUser("/api/me", { method: "DELETE" }).catch(() => null);
  if (!res?.ok) return { error: "We couldn't delete your account just now. Please try again." };
  (await cookies()).delete(SESSION_COOKIE);
  refresh();
  return {};
}

/** Follow a brand: email me when it has a sale of at least `minOff`% off (0: any sale). */
export async function saveAlert(slug: string, minOff: number): Promise<Result> {
  const res = await asUser(`/api/alerts/${encodeURIComponent(slug)}`, { method: "PUT", body: JSON.stringify({ min_off: minOff }) }).catch(() => null);
  if (!res) return { error: "We couldn't reach the server. Please try again." };
  if (res.status === 401) return { error: "Please sign in again." };
  if (!res.ok) return failure(res, "We couldn't save that alert.");
  refresh();
  return {};
}

export async function removeAlert(slug: string): Promise<Result> {
  const res = await asUser(`/api/alerts/${encodeURIComponent(slug)}`, { method: "DELETE" }).catch(() => null);
  if (!res?.ok) return { error: "We couldn't remove that alert. Please try again." };
  refresh();
  return {};
}

/** The "stop this alert" link in an email: works without signing in. */
export async function stopAlert(token: string): Promise<{ brand?: string; error?: string }> {
  try {
    const res = await fetch(`${API_URL}/api/alerts/stop`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), cache: "no-store",
    });
    if (res.status === 404) return { error: "This alert has already been stopped." };
    if (!res.ok) return { error: "We couldn't stop the alert just now. Please try again." };
    return { brand: (await res.json()).brand };
  } catch {
    return { error: "We couldn't reach the server. Please try again." };
  }
}

export type Suggested = { status?: "added" | "listed"; slug?: string; name?: string; error?: string };

/** Someone couldn't find a brand: pass its name and site on, for us to check by hand. `website` is the field
 *  people never see; only bots fill it in. */
export async function suggestBrand(name: string, url: string, website = ""): Promise<Suggested> {
  try {
    const res = await fetch(`${API_URL}/api/suggestions`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, url, website }), cache: "no-store",
    });
    if (!res.ok) return failure(res, "We couldn't send that just now. Please try again.");
    return await res.json();
  } catch {
    return { error: "We couldn't reach the server. Please try again in a minute." };
  }
}

/** Watch one product: tell me when it's at or below `target` rupees. */
export async function savePriceAlert(brand: string, handle: string, target: number): Promise<Result> {
  const res = await asUser(`/api/products/${encodeURIComponent(brand)}/${encodeURIComponent(handle)}/alert`, {
    method: "PUT", body: JSON.stringify({ target }),
  }).catch(() => null);
  if (!res) return { error: "We couldn't reach the server. Please try again." };
  if (res.status === 401) return { error: "Please sign in again." };
  if (!res.ok) return failure(res, "We couldn't save that alert.");
  refresh();
  return {};
}

export async function removePriceAlert(brand: string, handle: string): Promise<Result> {
  const res = await asUser(`/api/products/${encodeURIComponent(brand)}/${encodeURIComponent(handle)}/alert`, { method: "DELETE" }).catch(() => null);
  if (!res?.ok) return { error: "We couldn't stop that alert. Please try again." };
  refresh();
  return {};
}

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Keep this device's push address with the signed-in person's account. */
export async function savePush(sub: PushSub): Promise<Result> {
  const res = await asUser("/api/push/subscribe", { method: "POST", body: JSON.stringify(sub) }).catch(() => null);
  if (!res) return { error: "We couldn't reach the server. Please try again." };
  if (res.status === 401) return { error: "Please sign in again." };
  if (!res.ok) return failure(res, "We couldn't turn on notifications.");
  refresh();
  return {};
}

export async function forgetPush(endpoint: string): Promise<Result> {
  const res = await asUser("/api/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint }) }).catch(() => null);
  if (!res?.ok) return { error: "We couldn't turn off notifications. Please try again." };
  refresh();
  return {};
}

export async function testPush(): Promise<Result> {
  const res = await asUser("/api/push/test", { method: "POST" }).catch(() => null);
  if (!res?.ok) return { error: "We couldn't send a test just now." };
  return {};
}
