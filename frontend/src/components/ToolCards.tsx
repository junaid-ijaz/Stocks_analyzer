import Link from "next/link";
import { TOOLS } from "@/lib/tools";
import ToolIcon from "./ToolIcon";
import { NewMark } from "./ToolsMenu";

/** Every tool as a card: on the home page and the /tools page. `except`: leave out the tool you're on. */
export default function ToolCards({ except }: { except?: string } = {}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {TOOLS.filter((t) => t.href !== except).map((t) => (
        <li key={t.href}>
          <Link href={t.href} className="group flex h-full gap-4 rounded-xl border border-zinc-200 bg-white p-4 hover:border-emerald-400">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><ToolIcon name={t.icon} /></span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 font-semibold">{t.name}{t.isNew && <NewMark />}</span>
              <span className="mt-0.5 block text-sm text-zinc-600">{t.blurb}</span>
              <span className="mt-2 block text-sm font-medium text-emerald-700 group-hover:text-emerald-800">Open →</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "More free tools", at the foot of each tool's page: every page links to the others. */
export function MoreTools({ current }: { current: string }) {
  return (
    <section aria-labelledby="more-tools" className="space-y-3">
      <h2 id="more-tools" className="font-semibold">More free tools</h2>
      <ToolCards except={current} />
    </section>
  );
}
