"use client";

import { useSyncExternalStore } from "react";
import { ago, day } from "@/lib/format";

const noSubscribe = () => () => {};

/**
 * "3 hours ago", worked out in the browser: pages are built ahead and served for minutes, so a
 * time worked out on the server would go stale. Until then (and for search engines) the date.
 */
export default function Ago({ iso }: { iso: string }) {
  const text = useSyncExternalStore(noSubscribe, () => ago(iso), () => `on ${day(iso)}`);
  return <time dateTime={iso} title={day(iso)}>{text}</time>;
}
