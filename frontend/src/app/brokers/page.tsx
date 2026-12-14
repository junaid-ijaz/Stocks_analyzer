import type { Metadata } from "next";
import BrokerFinder from "@/components/BrokerFinder";
import JsonLd, { breadcrumbLd, faqLd, toolLd } from "@/components/JsonLd";
import { MoreTools } from "@/components/ToolCards";
import { MARKET_DATA } from "@/lib/features";
import { brokerList } from "@/lib/seo";

const DESCRIPTION = MARKET_DATA
  ? "Every stock broker licensed on the Pakistan Stock Exchange, with its PSX status, PSX's monthly top 10 rankings and which brokers open accounts online. Filter by city and choose with confidence."
  : "How to choose a stock broker in Pakistan, step by step: check it's licensed and active on PSX, open an account online or in person, compare costs and protect yourself.";
const NAME = MARKET_DATA ? "Broker finder" : "Choosing a broker";

/** PSX's own official lists, linked while we can't show their data here (lib/features.ts). */
const PSX_LISTS: [string, string, string][] = [
  ["PSX's broker directory", "Every licensed broker, with its status, licence number, address and phone. Search by name or city.", "https://www.psx.com.pk/psx/resources-and-tools/TREC-Holders"],
  ["PSX's top 10 brokers", "PSX's monthly rankings: most active accounts, most new accounts, most investors and the most traded.", "https://www.psx.com.pk/psx/resources-and-tools/investors/top-10-brokers"],
  ["Brokers that open accounts online", "PSX's list of brokers that let you open an account from home.", "https://www.psx.com.pk/psx/themes/psx/uploads/List-of-Online-Brokers-25-10-2024.xlsx"],
];

export const metadata: Metadata = {
  title: MARKET_DATA ? "Choose a stock broker in Pakistan: PSX brokers list and top 10" : "How to choose a stock broker in Pakistan",
  description: DESCRIPTION,
  alternates: { canonical: "/brokers" },
};

const STEPS: [string, React.ReactNode][] = [
  ["Make sure it's active on PSX", MARKET_DATA
    ? "Every broker below comes from PSX's own directory, with its licence number. Brokers PSX lists as suspended, closing or under litigation are hidden unless you ask for them: don't open a new account with one."
    : "Look the broker up in PSX's broker directory and check its status and licence number. Don't open a new account with one PSX lists as suspended, closing or under litigation."],
  ["Online or in person", "Many brokers open accounts online, from home. You'll usually need your CNIC and a bank account in your own name. If you'd rather sit with someone, choose one with an office in your city."],
  ["Trading Only, or a full broker", "A Trading Only broker places your orders, while a separate clearing firm keeps your shares and settles trades. Either way your shares sit in your own name at the CDC; the difference is who handles settlement."],
  ["Compare the costs", "Ask two or three brokers for their commission on each trade and any other charges, such as account opening or custody fees. Small differences add up if you trade often."],
  ["Try the app and the support", "Ask for a demo of the trading app, and check how quickly they answer the phone or a message. You'll rely on both when the market moves."],
  ["Protect yourself", "Pay money only into the broker's company bank account, never a person's. Never share your trading password. Ask for the CDC's text alerts and read your statements, so you see every movement of your shares."],
];

export default async function BrokersPage() {
  const data = MARKET_DATA ? await brokerList() : null;
  const active = data?.brokers.filter((b) => b.active) ?? [];
  const online = active.filter((b) => b.online).length;
  const topActive = data?.rankings.find((r) => r.key === "active")?.entries.slice(0, 3).map((e) => e.name) ?? [];
  const month = data?.period?.match(/to\s+\d+-([A-Za-z]+)-(\d+)/);
  const period = month ? `${month[1]} 20${month[2]}` : "the latest month";

  const faq: [string, string][] = [
    [
      "Which is the best stock broker in Pakistan?",
      MARKET_DATA
        ? `There's no single best broker: it depends on your city, whether you want to open an account online, and the costs and app you prefer. As a guide to popularity, PSX's own ranking for ${period} put ${topActive.length ? topActive.join(", ") : "a handful of large brokers"} first for the most active accounts. Compare two or three, and check each is active on PSX.`
        : "There's no single best broker: it depends on your city, whether you want to open an account online, and the costs and app you prefer. PSX publishes a monthly top 10 of brokers by active accounts, new accounts and number of investors, a useful guide to popularity. Compare two or three, and check each is active on PSX.",
    ],
    [
      "Can I open a stock account online in Pakistan?",
      MARKET_DATA
        ? `Yes. ${online ? `${online} active brokers` : "Many brokers"} are on PSX's list of brokers that open accounts online. You'll usually need your CNIC and a bank account in your own name. Use the "Opens accounts online" filter to see them.`
        : "Yes. PSX publishes a list of brokers that open accounts online. You'll usually need your CNIC and a bank account in your own name.",
    ],
    [
      "What does Trading Only mean?",
      "A Trading Only broker takes your buy and sell orders, while a separate clearing firm (a professional clearing member) keeps your shares and settles your trades. Your shares are still held in your own name at the CDC.",
    ],
    [
      "How do I check a broker is genuine?",
      `Find it in ${MARKET_DATA ? "this list, which comes from PSX's directory" : "PSX's broker directory"}, and check its status and licence number. Be wary of anyone offering to trade for you who isn't a licensed broker, and pay only into a broker's company bank account.`,
    ],
    [
      "Where do I complain about a broker?",
      "First to the broker itself. If that doesn't settle it, PSX takes complaints against its brokers through its investor complaints service, and the SECP has its own complaints service.",
    ],
  ];

  return (
    <div className="space-y-6">
      <JsonLd data={[
        toolLd(NAME, "/brokers", DESCRIPTION),
        faqLd(faq),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], [NAME, "/brokers"]]),
      ]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Choose a stock broker</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          {MARKET_DATA ? (
            <>
              Every broker licensed on the Pakistan Stock Exchange, with PSX&apos;s own monthly rankings, its status and who opens accounts online.
              No broker pays to be listed or ranked here: it&apos;s all PSX&apos;s published data, side by side.
            </>
          ) : (
            <>What to check before you open an account, step by step, and where to see PSX&apos;s official lists of brokers. No broker pays to be mentioned here.</>
          )}
        </p>
      </div>

      {MARKET_DATA ? <BrokerFinder initial={data} /> : <PsxLists />}

      <section aria-labelledby="how" className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
        <h2 id="how" className="font-semibold">How to choose a broker</h2>
        <ol className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-600 text-sm font-semibold text-white">{i + 1}</span>
              <span>
                <span className="block font-medium">{title}</span>
                <span className="mt-0.5 block text-sm text-zinc-600">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="font-semibold">Questions people ask</h2>
        <div className="mt-3 divide-y divide-zinc-100">
          {faq.map(([q, a]) => (
            <details key={q} className="group py-3">
              <summary className="cursor-pointer font-medium marker:text-zinc-400">{q}</summary>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-700">{a}</p>
            </details>
          ))}
        </div>
        {MARKET_DATA && <p className="mt-4 text-xs text-zinc-500">
          Source: the Pakistan Stock Exchange&apos;s directory of brokers (TRE certificate holders), its monthly top 10 brokers and its list of brokers
          that open accounts online{data?.online_list_date ? ` (dated ${new Date(data.online_list_date).toLocaleDateString("en-PK", { day: "numeric", month: "long", year: "numeric" })})` : ""}.
          Updated daily. For information only, not a recommendation of any broker: check with the broker, PSX or the SECP before you open an account.
          See <a href="https://www.psx.com.pk/psx/resources-and-tools/TREC-Holders" target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:underline">PSX&apos;s broker directory</a>.
        </p>}
      </section>

      <MoreTools current="/brokers" />
    </div>
  );
}

/** Until we can show PSX's broker data ourselves: where to find it on PSX's own site. */
function PsxLists() {
  return (
    <section aria-labelledby="psx-lists" className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="psx-lists" className="font-semibold">Check a broker on PSX&apos;s official lists</h2>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">Our broker finder: coming soon</span>
      </div>
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-3">
        {PSX_LISTS.map(([name, text, href]) => (
          <li key={href} className="min-w-0">
            <a href={href} target="_blank" rel="noopener noreferrer" className="group flex h-full flex-col rounded-lg border border-zinc-200 p-4 hover:border-emerald-400">
              <span className="font-medium group-hover:text-emerald-700">{name}</span>
              <span className="mt-1 flex-1 text-sm text-zinc-600">{text}</span>
              <span className="mt-3 text-sm font-medium text-emerald-700">On psx.com.pk ↗</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
