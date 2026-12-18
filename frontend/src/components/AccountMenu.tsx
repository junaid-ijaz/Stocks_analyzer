import Link from "next/link";
import { getMe } from "@/lib/session";
import SignInButton from "./SignInButton";

/** The header's corner: your picture, linking to your alerts, or "Sign in". Reads the cookie: render in <Suspense>. */
export default async function AccountMenu() {
  const me = await getMe();
  if (!me) return <SignInButton />;
  const { user, alerts } = me;
  const initial = (user.name ?? user.email).trim().charAt(0).toUpperCase();
  return (
    <Link href="/account" aria-label={`Your alerts (${alerts.length})`} title="Your alerts"
      className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-full border border-line bg-sand font-display text-ink transition-colors hover:border-ink">
      {user.picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.picture} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
      ) : initial}
      {alerts.length > 0 && <span aria-hidden className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-sale" />}
    </Link>
  );
}
