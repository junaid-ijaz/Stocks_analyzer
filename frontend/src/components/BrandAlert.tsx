import { getMe } from "@/lib/session";
import AlertButton from "./AlertButton";

/** The alert button for one brand, knowing who's signed in. Render inside <Suspense>: it reads the cookie. */
export default async function BrandAlert({ slug, name, variant }: { slug: string; name: string; variant?: "solid" | "quiet" }) {
  const me = await getMe();
  const current = me?.alerts.find((a) => a.slug === slug)?.min_off ?? null;
  return <AlertButton slug={slug} name={name} signedIn={me != null} current={current} variant={variant} />;
}
