"use client";

import Script from "next/script";
import { useEffect, useSyncExternalStore } from "react";
import { ADSENSE_CLIENT, ADS_ON, inEurope, onChoiceChange, savedChoice } from "@/lib/consent";

/**
 * Google AdSense, when NEXT_PUBLIC_ADSENSE_CLIENT is set: nothing at all without it. In Europe and the UK,
 * Google's own consent banner (set up in AdSense, Privacy & messaging) asks before any ad cookie. Elsewhere,
 * someone who turns ads off in "Cookie settings" still sees ads, but none picked for them.
 */
const personalised = () => inEurope() || savedChoice()?.ads !== false; // in Europe, Google's banner decides

export default function AdSense() {
  const personal = useSyncExternalStore(onChoiceChange, personalised, () => true);
  useEffect(() => {
    if (!ADS_ON) return;
    // Read by AdSense when it asks for each ad.
    const w = window as unknown as { adsbygoogle?: unknown[] & { requestNonPersonalizedAds?: number } };
    w.adsbygoogle ??= [];
    w.adsbygoogle.requestNonPersonalizedAds = personal ? 0 : 1;
  }, [personal]);
  if (!ADS_ON) return null;
  return (
    <Script id="adsense" async crossOrigin="anonymous" strategy="afterInteractive"
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`} />
  );
}
