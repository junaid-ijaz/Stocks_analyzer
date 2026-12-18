import type { BrandSale, Deal, Section } from "./api";

/**
 * The searches people make beyond a brand's name ("women's sale", "50% off sale", "designer sale"):
 * one page each at /sale/<key>, built from the same live data, with its own words and questions.
 */
export type Topic = {
  key: string;
  /** Short name, for links. */
  label: string;
  /** The page title: what people type, then the answer. */
  title: string;
  /** The page's main heading, as [before, emphasised]. */
  heading: [string, string];
  intro: string;
  /** Which brands' sales belong here, and the discount to show for each. */
  section?: Section;
  kind?: "designer" | "everyday";
  minOff?: number;
  faq: (n: number, total: number) => [string, string][];
};

const timing: [string, string] = [
  "When are the big sales in Pakistan?",
  "Most brands hold their biggest sales at the end of each season: winter sales from December into January, and summer sales from July into August. Many also run sales for 11.11, White Friday in November, and before the Eids.",
];

export const TOPICS: Topic[] = [
  {
    key: "women", label: "Women's sale", section: "women",
    title: "Women's sale in Pakistan: lawn, pret & unstitched",
    heading: ["Women's clothing", "on sale now"],
    intro: "Every brand with women's lawn, pret, unstitched suits and formals reduced right now, biggest discount first, with the best pieces.",
    faq: (n, t) => [
      ["Which women's clothing brands are on sale right now?", n ? `${n} of the ${t} brands we follow that dress women have a sale on. They're listed on this page, biggest discount first.` : "None right now. We check every few hours, so look again soon."],
      ["Are unstitched suits and lawn included?", "Yes. We read every piece in each brand's own online shop, unstitched and ready-to-wear alike, and count it here when its price is below its original price."],
      timing,
    ],
  },
  {
    key: "men", label: "Men's sale", section: "men",
    title: "Men's sale in Pakistan: kurta, shalwar kameez & more",
    heading: ["Men's clothing", "on sale now"],
    intro: "Kurtas, shalwar kameez, waistcoats, shirts and jeans reduced right now at Pakistan's menswear brands, biggest discount first.",
    faq: (n, t) => [
      ["Which men's clothing brands are on sale right now?", n ? `${n} of the ${t} brands we follow that dress men have a sale on. They're listed on this page, biggest discount first.` : "None right now. We check every few hours, so look again soon."],
      ["Do you include shoes and accessories?", "No. We follow clothes only: shoes, fragrance, watches and bags are left out, so the discounts you see are on clothing."],
      timing,
    ],
  },
  {
    key: "kids", label: "Kids' sale", section: "kids",
    title: "Kids' clothing sale in Pakistan: girls & boys",
    heading: ["Kids' clothing", "on sale now"],
    intro: "Girls', boys' and baby clothes on sale right now, from kids' brands and the kids' ranges of the big high-street names.",
    faq: (n, t) => [
      ["Which kids' clothing brands are on sale right now?", n ? `${n} of the ${t} brands we follow that dress children have a sale on. They're listed on this page, biggest discount first.` : "None right now. We check every few hours, so look again soon."],
      ["How do you tell kids' clothes from the rest?", "From how each shop labels its pieces: words like girls, boys, kids, junior and baby in the product's name, type or tags."],
      timing,
    ],
  },
  {
    key: "designer", label: "Designer sale", kind: "designer",
    title: "Designer sale in Pakistan: luxury pret & formals",
    heading: ["Designer labels", "on sale now"],
    intro: "Luxury pret, formals and bridal-season pieces from Pakistan's designer labels, reduced right now, biggest discount first.",
    faq: (n, t) => [
      ["Which designer brands are on sale right now?", n ? `${n} of the ${t} designer labels we follow have a sale on. They're listed on this page, biggest discount first.` : "None right now. Designer labels hold fewer sales than the high street, so check back often."],
      ["Do designer brands have sales?", "Yes, though less often than high-street brands: usually at the end of a season, and sometimes for White Friday. Discounts on luxury pret are often 20 to 50%."],
      timing,
    ],
  },
  {
    key: "high-street", label: "High-street sale", kind: "everyday",
    title: "High-street sale in Pakistan: brands on sale now",
    heading: ["High-street brands", "on sale now"],
    intro: "Pakistan's everyday high-street and online brands with a sale on right now, biggest discount first.",
    faq: (n, t) => [
      ["Which high-street brands are on sale right now?", n ? `${n} of the ${t} high-street and online brands we follow have a sale on. They're listed on this page, biggest discount first.` : "None right now. We check every few hours, so look again soon."],
      timing,
    ],
  },
  {
    key: "50-off", label: "50% off and more", minOff: 50,
    title: "50% off sale in Pakistan: half price and more",
    heading: ["Half price", "and more"],
    intro: "Brands with at least one piece at 50% off or more right now: the deepest sales in Pakistan today.",
    faq: (n) => [
      ["Which brands have 50% off right now?", n ? `${n} brands have pieces at 50% off or more today. They're listed on this page, biggest discount first.` : "None right now. Big discounts usually come at the end of a season."],
      ["Is everything in the shop half price?", "Usually not. \"Up to 50% off\" means the biggest discount we found; each brand also shows its typical discount, the middle of all its reductions."],
      timing,
    ],
  },
  {
    key: "70-off", label: "70% off and more", minOff: 70,
    title: "70% off sale in Pakistan: the deepest discounts",
    heading: ["70% off", "and more"],
    intro: "The deepest cuts in Pakistan right now: brands with pieces at 70% off or more, often the last of a season's stock.",
    faq: (n) => [
      ["Which brands have 70% off right now?", n ? `${n} brands have pieces at 70% off or more today. They're listed on this page.` : "None right now. Discounts this deep usually come at the very end of a season."],
      ["Why are some pieces so cheap?", "Very deep discounts are usually end-of-season stock in a few sizes. Check the sizes in the brand's shop before you set your heart on one."],
    ],
  },
];

export const TOPIC_BY_KEY = new Map(TOPICS.map((t) => [t.key, t]));

/** The brand's biggest discount on what this topic is about. */
export function topicOff(t: Topic, b: BrandSale): number {
  if (!b.sale) return 0;
  return t.section ? b.sale.sections.find((s) => s.name === t.section)?.max_off ?? 0 : b.sale.max_off;
}

/** Brands this topic is about (who they dress, what kind), and those with a sale on for it. */
export function topicBrands(t: Topic, brands: BrandSale[]) {
  const about = brands.filter((b) => (!t.section || b.sections.includes(t.section)) && (!t.kind || b.kind === t.kind));
  const onSale = about
    .filter((b) => b.sale?.status === "sale" && topicOff(t, b) > 0 && topicOff(t, b) >= (t.minOff ?? 0))
    .sort((a, b) => topicOff(t, b) - topicOff(t, a));
  return { about, onSale };
}

export function topicDeals(t: Topic, deals: Deal[], kindOf: Map<string, string | undefined>): Deal[] {
  return deals.filter((d) => (!t.section || d.section === t.section) && (!t.kind || kindOf.get(d.brand) === t.kind) && d.off * 100 >= (t.minOff ?? 0));
}

/** "Winter sale 2026": what people search for at this time of year, from the date we last read the shops. */
export function season(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const m = d.getUTCMonth() + 1;
  const y = d.getUTCFullYear();
  if (m === 12 || m <= 2) return `Winter sale ${y}`;
  if (m >= 6 && m <= 8) return `Summer sale ${y}`;
  if (m === 11) return `White Friday sale ${y}`;
  if (m >= 3 && m <= 5) return `Lawn sale ${y}`;
  return `Sale ${y}`;
}
