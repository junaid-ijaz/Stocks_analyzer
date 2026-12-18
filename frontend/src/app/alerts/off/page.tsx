import type { Metadata } from "next";
import { Suspense } from "react";
import StopAlert from "@/components/StopAlert";
import { CAPS } from "@/components/Sale";

export const metadata: Metadata = { title: "Stop a sale alert", robots: { index: false } };

export default function StopPage({ searchParams }: PageProps<"/alerts/off">) {
  return (
    <div className="mx-auto max-w-xl space-y-8 py-10 text-center">
      <div className={`${CAPS} text-gold`}>Sale alerts</div>
      <h1 className="font-display text-4xl font-light tracking-tight">Stop this alert?</h1>
      <p className="text-muted">We&apos;ll stop emailing you about this brand. Your other alerts stay on.</p>
      <Suspense fallback={null}>
        <Stop searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Stop({ searchParams }: Pick<PageProps<"/alerts/off">, "searchParams">) {
  const { token } = await searchParams;
  return <StopAlert token={typeof token === "string" ? token : ""} />;
}
