/** Our guides: original writing, each with live numbers from the brands we follow. */
export const GUIDES = [
  {
    slug: "sale-calendar",
    title: "When do Pakistani brands have their sales?",
    short: "The sale calendar",
    description: "A month-by-month guide to clothing sales in Pakistan: winter and summer end-of-season sales, White Friday, Eid and 14 August, with what's on sale right now.",
    intro: "Most brands follow the same rhythm through the year. Here's when the big sales usually come, and why.",
  },
  {
    slug: "real-sale",
    title: "How to spot a real sale",
    short: "Spotting a real sale",
    description: "\"Up to 70% off\" can mean three pieces. How to read a sale banner, what to check before you buy, and how we tell a real sale from a few markdowns.",
    intro: "\"Up to 70% off\" is a promise about one piece. Here's how to tell what a sale is really worth.",
  },
  {
    slug: "fabric-words",
    title: "Lawn, pret, unstitched: what the words mean",
    short: "Lawn, pret, unstitched",
    description: "A plain guide to the words Pakistani clothing brands use: lawn, khaddar, karandi, cambric, pret, unstitched, 2-piece and 3-piece, and when each is on sale.",
    intro: "The words on a sale page tell you what you're getting and when it's cheapest. A plain guide to the common ones.",
  },
] as const;

export type GuideSlug = (typeof GUIDES)[number]["slug"];
export const GUIDE_BY_SLUG = Object.fromEntries(GUIDES.map((g) => [g.slug, g])) as Record<GuideSlug, (typeof GUIDES)[number]>;
export const GUIDES_UPDATED = "2026-12-19";
