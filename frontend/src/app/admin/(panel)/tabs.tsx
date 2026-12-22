"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CAPS } from "@/components/Sale";
import { adminLogOut } from "../actions";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/visitors", label: "Visitor journeys" },
  { href: "/admin/suggestions", label: "Suggested brands" },
];

export default function AdminTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line pb-4">
      <span className={`${CAPS} text-gold`}>Admin</span>
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}
          className={`text-sm ${path === t.href ? "text-ink underline decoration-gold decoration-2 underline-offset-8" : "text-muted hover:text-ink"}`}>
          {t.label}
        </Link>
      ))}
      <button type="button" onClick={() => adminLogOut()} className="ml-auto cursor-pointer text-sm text-muted underline underline-offset-4 hover:text-sale">
        Sign out
      </button>
    </nav>
  );
}
