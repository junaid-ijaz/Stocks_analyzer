/**
 * Cookie consent. In Europe and the UK the law asks us to get consent before any cookie that isn't
 * needed for the site to work: here, Google Analytics and, once they're on, Google's ads. Everywhere
 * else they're on by default, and anyone can switch them off from "Cookie settings" in the footer.
 *
 * Once ads are on, Google requires a consent tool it has certified for visitors in Europe and the UK.
 * We use Google's own (AdSense > Privacy & messaging > European regulations message), so there our
 * banner steps aside and Google's asks instead.
 */

/** The AdSense publisher ID, like "ca-pub-1234567890123456". Empty: no ads anywhere on the site. */
export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "";
export const ADS_ON = /^ca-pub-\d{10,20}$/.test(ADSENSE_CLIENT);

export type Choice = { analytics: boolean; ads: boolean };

const COOKIE = "fv_consent";
const DAYS = 180;
const CHANGED = "fv-consent-changed";
const OPEN = "fv-consent-open";

/** The EEA, the UK and Switzerland, as Google's consent settings name them. */
export const EUROPE = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL",
  "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH",
];

/** Places outside "Europe/..." clocks that are still in the EEA: islands and France's overseas regions. */
const EUROPEAN_ZONES = new Set([
  "Atlantic/Canary", "Atlantic/Madeira", "Atlantic/Azores", "Atlantic/Reykjavik", "Atlantic/Faroe", "Arctic/Longyearbyen",
  "Asia/Nicosia", "Asia/Famagusta", "Indian/Reunion", "Indian/Mayotte", "America/Guadeloupe", "America/Martinique",
  "America/Cayenne", "America/St_Barthelemy", "America/Marigot",
]);

/**
 * Whether the visitor seems to be in Europe or the UK, from their computer's time zone: no lookup, nothing
 * sent anywhere. It errs towards asking: anyone on a European clock is asked, which costs nothing.
 */
export function inEurope(): boolean {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    return zone.startsWith("Europe/") || EUROPEAN_ZONES.has(zone);
  } catch {
    return true;
  }
}

/** Their saved choice, or null if they haven't made one. */
export function savedChoice(): Choice | null {
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw));
    return { analytics: v.analytics === true, ads: v.ads === true };
  } catch {
    return null;
  }
}

/** What applies now: their choice, or else on outside Europe and off inside it. */
export function currentChoice(): Choice {
  return savedChoice() ?? (inEurope() ? { analytics: false, ads: false } : { analytics: true, ads: true });
}

/** Google's consent signals for a choice. */
export function signals(c: Choice) {
  const ads = c.ads && ADS_ON ? "granted" : "denied";
  return { analytics_storage: c.analytics ? "granted" : "denied", ad_storage: ads, ad_user_data: ads, ad_personalization: ads };
}

/** Save a choice for 180 days, tell Google, and let the page know. Saying no also clears Analytics' cookies. */
export function saveChoice(c: Choice) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify({ ...c, at: new Date().toISOString() }))}; Max-Age=${DAYS * 86400}; Path=/; SameSite=Lax${secure}`;
  const w = window as unknown as { gtag?: (...a: unknown[]) => void };
  w.gtag?.("consent", "update", signals(c));
  if (!c.analytics) {
    // _ga cookies are set on the site's own domain: clear them for this host and its parent.
    const host = location.hostname.replace(/^www\./, "");
    for (const name of document.cookie.split("; ").map((x) => x.split("=")[0]).filter((n) => n.startsWith("_ga"))) {
      for (const domain of ["", `; Domain=${host}`, `; Domain=.${host}`]) document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
    }
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** For useSyncExternalStore: re-read when the choice changes. */
export function onChoiceChange(fn: () => void) {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}

/** Open the cookie settings: Google's when it's the one asking, otherwise ours. */
export function openCookieSettings() {
  const w = window as unknown as { googlefc?: { callbackQueue: unknown[]; showRevocationMessage: () => void } };
  if (ADS_ON && inEurope() && w.googlefc) {
    w.googlefc.callbackQueue.push(w.googlefc.showRevocationMessage);
    return;
  }
  window.dispatchEvent(new Event(OPEN));
}

export function onOpenRequest(fn: () => void) {
  window.addEventListener(OPEN, fn);
  return () => window.removeEventListener(OPEN, fn);
}
