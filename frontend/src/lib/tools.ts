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
}

export const TOOLS: Tool[] = [
  {
    href: "/dividends",
    name: "Dividend income planner",
    blurb: "Choose a monthly income and see how much to invest, and in which steady dividend payers.",
    icon: "income",
  },
  {
    href: "/zakat",
    name: "Zakat calculator",
    blurb: "Your zakat on cash, gold, silver and PSX shares at today's prices. Private to your device.",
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
    name: "Broker finder",
    blurb: "Every PSX broker with its status, PSX's monthly top 10 and who opens accounts online.",
    icon: "broker",
    isNew: true,
  },
  {
    href: "/portfolio",
    name: "Portfolio check-up",
    blurb: "Add the shares you own and get a plain-language check-up: what looks good, and what to watch.",
    icon: "portfolio",
  },
];
