import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountActions, AlertList } from "@/components/AlertList";
import GoogleButton from "@/components/GoogleButton";
import InstallButton from "@/components/InstallButton";
import PriceAlertList from "@/components/PriceAlertList";
import PushToggle from "@/components/PushToggle";
import { CAPS } from "@/components/Sale";
import { getMe } from "@/lib/session";
import { salesNow } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Your sale alerts",
  robots: { index: false },
};

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <header className="rise">
        <div className={`${CAPS} text-gold`}>Sale alerts</div>
        <h1 className="mt-4 font-display text-5xl font-light leading-[1.05] tracking-tight">Your alerts</h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted">We email you when a brand you follow has a sale on, or a piece you watch drops to your price.</p>
      </header>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-sand/60" />}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const [me, sales] = await Promise.all([getMe(), salesNow()]);
  if (!me) {
    return (
      <section className="rounded-3xl border border-line bg-surface p-8 text-center sm:p-10">
        <h2 className="font-display text-2xl">Sign in to see your alerts</h2>
        <p className="mx-auto mt-3 max-w-sm text-muted">Follow the brands you love and we&apos;ll tell you when they go on sale.</p>
        <div className="mt-6"><GoogleButton text="signin_with" /></div>
      </section>
    );
  }
  const brands = (sales?.brands ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const bySlug = new Map(brands.map((b) => [b.slug, b]));
  const rows = me.alerts.map((a) => {
    const b = bySlug.get(a.slug);
    return { slug: a.slug, min_off: a.min_off, name: b?.name ?? a.slug, status: b?.sale?.status ?? null, max_off: b?.sale?.max_off ?? 0 };
  });
  return (
    <div className="space-y-12">
      <p className="text-sm text-muted">
        Signed in as <span className="text-ink">{me.user.name ? `${me.user.name} · ` : ""}{me.user.email}</span>. Alerts go to this address.
      </p>
      <section className="space-y-4">
        <h2 className={`${CAPS} text-gold`}>Brands you follow</h2>
        <AlertList alerts={rows} brands={brands.map((b) => ({ slug: b.slug, name: b.name }))} />
      </section>
      <section className="space-y-4">
        <h2 className={`${CAPS} text-gold`}>Pieces you&apos;re watching</h2>
        <PriceAlertList alerts={me.price_alerts} />
      </section>
      <section className="space-y-4">
        <PushToggle />
        <InstallButton />
      </section>
      <div className="space-y-4 border-t border-line pt-8">
        <AccountActions />
        <p className="text-xs text-faint">Deleting your account removes your name, email and alerts straight away. <a href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy policy</a></p>
      </div>
    </div>
  );
}
