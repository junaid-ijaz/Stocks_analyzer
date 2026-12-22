import type { Metadata } from "next";
import { Suspense } from "react";
import { CAPS } from "@/components/Sale";
import LoginForm from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default function AdminLogin({ searchParams }: PageProps<"/admin/login">) {
  return (
    <div className="mx-auto max-w-sm space-y-8 py-10">
      <header className="text-center">
        <div className={`${CAPS} text-gold`}>Admin</div>
        <h1 className="mt-3 font-display text-4xl font-light tracking-tight">Sign in</h1>
        <p className="mt-3 text-sm text-muted">This page is for the site&apos;s admin only.</p>
      </header>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-sand/60" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/admin/login">, "searchParams">) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : "/admin"} />;
}
