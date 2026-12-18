/**
 * Every free tool on the site, in the order shown. The header's Tools menu, the phone menu, the
 * /tools page, the footer and the sitemap all read this list: to add a tool, add it here.
 */

export type ToolIcon = "zakat" | "tax";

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
    href: "/zakat",
    name: "Zakat calculator",
    blurb: "Your zakat on cash, gold, silver and shares, with today's gold and silver prices. Private to your device.",
    icon: "zakat",
  },
  {
    href: "/salary-tax",
    name: "Salary tax calculator",
    blurb: "Your take-home pay under this year's slabs, and what a raise, bonus or job offer is worth after tax.",
    icon: "tax",
  },
];
