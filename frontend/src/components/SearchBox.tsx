"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SearchBox() {
  const router = useRouter();
  const [value, setValue] = useState("");

  return (
    <form
      className="ml-auto w-full max-w-xs"
      onSubmit={(e) => {
        e.preventDefault();
        const symbol = value.trim().toUpperCase();
        if (/^[A-Z0-9]{1,12}$/.test(symbol)) {
          router.push(`/stock/${symbol}`);
          setValue("");
        }
      }}
    >
      <label className="sr-only" htmlFor="symbol-search">Stock symbol</label>
      <input
        id="symbol-search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Symbol, e.g. OGDC, LUCK, MEBL"
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm uppercase placeholder:normal-case placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
      />
    </form>
  );
}
