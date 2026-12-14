import type { Metadata } from "next";
import BrokerFinder from "@/components/BrokerFinder";
import JsonLd, { breadcrumbLd, faqLd, toolLd } from "@/components/JsonLd";
import { MoreTools } from "@/components/ToolCards";
import { brokerList } from "@/lib/seo";

const DESCRIPTION = "Every stock broker licensed on the Pakistan Stock Exchange, with its PSX status, PSX's monthly top 10 rankings and which brokers open accounts online. Filter by city and choose with confidence.";

export const metadata: Metadata = {
  title: "Choose a stock broker in Pakistan: PSX brokers list and top 10",
  description: DESCRIPTION,
  alternates: { canonical: "/brokers" },
};

const STEPS: [string, React.ReactNode][] = [
  ["Make sure it's active on PSX", "Every broker below comes from PSX's own directory, with its licence number. Brokers PSX lists as suspended, closing or under litigation are hidden unless you ask for them: don't open a new account with one."],
  ["Online or in person", "Many brokers open accounts online, from home. You'll usually need your CNIC and a bank account in your own name. If you'd rather sit with someone, choose one with an office in your city."],
  ["Trading Only, or a full broker", "A Trading Only broker places your orders, while a separate clearing firm keeps your shares and settles trades. Either way your shares sit in your own name at the CDC; the difference is who handles settlement."],
  ["Compare the costs", "Ask two or three brokers for their commission on each trade and any other charges, such as account opening or custody fees. Small differences add up if you trade often."],
  ["Try the app and the support", "Ask for a demo of the trading app, and check how quickly they answer the phone or a message. You'll rely on both when the market moves."],
  ["Protect yourself", "Pay money only into the broker's company bank account, never a person's. Never share your trading password. Ask for the CDC's text alerts and read your statements, so you see every movement of your shares."],
];

export default async function BrokersPage() {
  const data = await brokerList();
  const active = data?.brokers.filter((b) => b.active) ?? [];
  const online = active.filter((b) => b.online).length;
  const topActive = data?.rankings.find((r) => r.key === "active")?.entries.slice(0, 3).map((e) => e.name) ?? [];
  const month = data?.period?.match(/to\s+\d+-([A-Za-z]+)-(\d+)/);
  const period = month ? `${month[1]} 20${month[2]}` : "the latest month";

  const faq: [string, string][] = [
    [
      "Which is the best stock broker in Pakistan?",
      `There's no single best broker: it depends on your city, whether you want to open an account online, and the costs and app you prefer. As a guide to popularity, PSX's own ranking for ${period} put ${topActive.length ? topActive.join(", ") : "a handful of large brokers"} first for the most active accounts. Compare two or three, and check each is active on PSX.`,
    ],
    [
      "Can I open a stock account online in Pakistan?",
      `Yes. ${online ? `${online} active brokers` : "Many brokers"} are on PSX's list of brokers that open accounts online. You'll usually need your CNIC and a bank account in your own name. Use the "Opens accounts online" filter to see them.`,
    ],
    [
      "What does Trading Only mean?",
      "A Trading Only broker takes your buy and sell orders, while a separate clearing firm (a professional clearing member) keeps your shares and settles your trades. Your shares are still held in your own name at the CDC.",
    ],
    [
      "How do I check a broker is genuine?",
      "Find it in this list, which comes from PSX's directory, and check its status and licence number. Be wary of anyone offering to trade for you who isn't a licensed broker, and pay only into a broker's company bank account.",
    ],
    [
      "Where do I complain about a broker?",
      "First to the broker itself. If that doesn't settle it, PSX takes complaints against its brokers through its investor complaints service, and the SECP has its own complaints service.",
    ],
  ];

  return (
    <div className="space-y-6">
      <JsonLd data={[
        toolLd("Broker finder", "/brokers", DESCRIPTION),
        faqLd(faq),
        breadcrumbLd([["Home", "/"], ["Tools", "/tools"], ["Broker finder", "/brokers"]]),
      ]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Choose a stock broker</h1>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Every broker licensed on the Pakistan Stock Exchange, with PSX&apos;s own monthly rankings, its status and who opens accounts online.
          No broker pays to be listed or ranked here: it&apos;s all PSX&apos;s published data, side by side.
        </p>
      </div>

      <BrokerFinder initial={data} />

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
        <p className="mt-4 text-xs text-zinc-500">
          Source: the Pakistan Stock Exchange&apos;s directory of brokers (TRE certificate holders), its monthly top 10 brokers and its list of brokers
          that open accounts online{data?.online_list_date ? ` (dated ${new Date(data.online_list_date).toLocaleDateString("en-PK", { day: "numeric", month: "long", year: "numeric" })})` : ""}.
          Updated daily. For information only, not a recommendation of any broker: check with the broker, PSX or the SECP before you open an account.
          See <a href="https://www.psx.com.pk/psx/resources-and-tools/TREC-Holders" target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:underline">PSX&apos;s broker directory</a>.
        </p>
      </section>

      <MoreTools current="/brokers" />
    </div>
  );
}
