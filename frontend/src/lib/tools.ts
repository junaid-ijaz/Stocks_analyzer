import { MARKET_DATA } from "./features";

/**
 * Every tool on the site, in the order shown. The header's Tools menu, the phone menu, the home
 * page, the /tools page, the footer and the sitemap all read this list: to add a tool, add it here.
 */

export type ToolIcon = "income" | "zakat" | "tax" | "portfolio" | "broker";

export interface Tool {
  href: string;
  name: string;
  /** One line: what it does for you. */
  blurb: string;
  icon: ToolIcon;
  /** Shows a "New" mark, for a few weeks after launch. */
  isNew?: boolean;
  /** Built on PSX's prices: hidden until we have PSX's data licence (lib/features.ts). */
  marketData?: boolean;
}

const ALL: Tool[] = [
  {
    href: "/dividends",
    name: "Dividend income planner",
    blurb: "Choose a monthly income and see how much to invest, and in which steady dividend payers.",
    icon: "income",
    marketData: true,
  },
  {
    href: "/zakat",
    name: "Zakat calculator",
    blurb: MARKET_DATA
      ? "Your zakat on cash, gold, silver and PSX shares at today's prices. Private to your device."
      : "Your zakat on cash, gold, silver and shares, with today's gold and silver prices. Private to your device.",
    icon: "zakat",
    isNew: true,
  },
  {
    href: "/salary-tax",
    name: "Salary tax calculator",
    blurb: "Your take-home pay under this year's slabs, and what a raise, bonus or job offer is worth after tax.",
    icon: "tax",
    isNew: true,
  },
  {
    href: "/brokers",
    name: MARKET_DATA ? "Broker finder" : "Choosing a broker",
    blurb: MARKET_DATA
      ? "Every PSX broker with its status, PSX's monthly top 10 and who opens accounts online."
      : "How to choose a stock broker in Pakistan, step by step, and how to check one is licensed.",
    icon: "broker",
    isNew: true,
  },
  {
    href: "/portfolio",
    name: "Portfolio check-up",
    blurb: "Add the shares you own and get a plain-language check-up: what looks good, and what to watch.",
    icon: "portfolio",
    marketData: true,
  },
];

export const TOOLS: Tool[] = ALL.filter((t) => MARKET_DATA || !t.marketData);
