"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

const toTop = () => window.scrollTo({ top: 0, behavior: "instant" });

/**
 * Opening a page always starts at its top, even when it is the page already open (Next.js
 * leaves that one where it was). Back and forward still return to where the reader was.
 */
export default function ScrollToTop() {
  const pathname = usePathname();
  const last = useRef(pathname);
  const goingBack = useRef(false);

  useEffect(() => {
    const onBack = () => { goingBack.current = true; };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      goingBack.current = false;
      if (link && !link.target && !link.hash && link.origin === location.origin && link.pathname === location.pathname && link.pathname.startsWith("/brands/")) toTop();
    };
    window.addEventListener("popstate", onBack);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onBack);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (!goingBack.current && !location.hash) toTop();
    goingBack.current = false;
  }, [pathname]);

  return null;
}
