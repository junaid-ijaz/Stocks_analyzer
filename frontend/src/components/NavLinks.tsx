"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/", label: "On sale now" },
  { href: "/deals", label: "Best deals" },
  { href: "/brands", label: "Brands" },
  { href: "/guides", label: "Guides" },
];

const current = (path: string, href: string) => (href === "/" ? path === "/" || path.startsWith("/sale/") : href === "/brands" ? path.startsWith("/brands") : path.startsWith(href));

/** The header's links, with the page you're on underlined. */
export default function NavLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} aria-current={current(path, n.href) ? "page" : undefined}
          className="relative py-2 text-[0.8rem] font-medium uppercase tracking-[0.14em] text-muted transition-colors hover:text-ink aria-[current=page]:text-ink after:absolute after:inset-x-0 after:-bottom-px after:h-px after:origin-left after:scale-x-0 after:bg-ink after:transition-transform hover:after:scale-x-100 aria-[current=page]:after:scale-x-100">
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
