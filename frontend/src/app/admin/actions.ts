"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { API_URL } from "@/lib/api";
import { ADMIN_COOKIE, asAdmin, safeNext } from "@/lib/admin";

/** Check the admin username and password with the API; on success, keep its session in a cookie and go on. */
export async function adminLogIn(username: string, password: string, next: string): Promise<{ error: string }> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/admin/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }), cache: "no-store",
    });
  } catch {
    return { error: "We couldn't reach the API. Is it running?" };
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { error: typeof body.detail === "string" ? body.detail : "We couldn't sign you in. Please try again." };
  }
  const { token, max_age } = await res.json();
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: max_age,
  });
  redirect(safeNext(next));
}

export async function adminLogOut(): Promise<void> {
  await asAdmin("/api/admin/logout", { method: "POST" }).catch(() => null);
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

export type ShopCheck = { ok: boolean; reason?: string; domain?: string; sample?: string[]; prices?: string[]; line?: string; error?: string };

/** Does this suggested shop run on Shopify, so we can read its prices? */
export async function checkSuggestion(key: string): Promise<ShopCheck> {
  const res = await asAdmin("/api/admin/suggestions/check", { method: "POST", body: JSON.stringify({ key }) }).catch(() => null);
  if (!res?.ok) return { ok: false, error: res?.status === 401 ? "Your admin session has ended: sign in again." : "We couldn't run the check just now." };
  return res.json();
}

/** Take a suggestion off the list, once it's been added or turned down. */
export async function suggestionDone(key: string): Promise<{ error?: string }> {
  const res = await asAdmin("/api/admin/suggestions/done", { method: "POST", body: JSON.stringify({ key }) }).catch(() => null);
  if (!res?.ok && res?.status !== 404) return { error: "We couldn't update the list just now." };
  refresh();
  return {};
}
