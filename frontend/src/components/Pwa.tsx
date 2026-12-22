"use client";

import { useEffect } from "react";
import { setUpPwa } from "@/lib/pwa";

let done = false;

/** Registers the service worker and listens for the install prompt, once per page load. */
export default function Pwa() {
  useEffect(() => {
    if (done) return;
    done = true;
    setUpPwa();
  }, []);
  return null;
}
