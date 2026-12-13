/**
 * Zakat: 2.5% of the wealth you have held for a lunar year, once it is at least the nisab.
 * Pure arithmetic, so the page and its tests share it. The rules are the commonly agreed ones;
 * where scholars differ (shares held for dividends, which metal sets the nisab) the person chooses.
 */

export const RATE = 0.025;
export const TOLA_GRAMS = 11.664;
/** Nisab: 52.5 tola (612.36 g) of silver, or 7.5 tola (87.48 g) of gold. */
export const NISAB_TOLA = { silver: 52.5, gold: 7.5 } as const;

export type Metal = keyof typeof NISAB_TOLA;

/**
 * Why the shares are held, which decides how much of them counts:
 * trade: bought to sell at a profit, so the whole market value counts.
 * hold: kept for dividends, so only your part of the company's zakatable assets (cash,
 * receivables, stock for sale) counts. If that part isn't known, the whole value, to be safe.
 */
export type Intent = "trade" | "hold";

export interface ShareLine {
  symbol: string;
  name: string;
  shares: number;
  price: number | null;
  intent: Intent;
  /** For "hold": the zakatable assets as a % of the share price, from the company's accounts. Null: not known. */
  zakatablePct: number | null;
}

export interface ZakatInput {
  nisab: Metal;
  goldPricePerTola: number;
  silverPricePerTola: number;
  cash: number;
  goldTola: number;
  silverTola: number;
  shares: ShareLine[];
  otherInvestments: number;
  owedToYou: number;
  businessStock: number;
  debts: number;
  alreadyDeducted: number;
}

export interface ShareResult {
  symbol: string;
  value: number | null;
  counted: number;
  /** True when a dividend holding counted in full because its zakatable part wasn't given. */
  fullValueToBeSafe: boolean;
}

export interface ZakatResult {
  parts: { label: string; amount: number }[];
  shares: ShareResult[];
  assets: number;
  debts: number;
  net: number;
  /** Null when the chosen metal's price is missing, so the nisab can't be known. */
  nisabValue: number | null;
  /** Null when the nisab is unknown. */
  aboveNisab: boolean | null;
  zakat: number;
  alreadyDeducted: number;
  toPay: number;
  /** Shares whose price we don't have: their value isn't in the totals. */
  unpriced: string[];
}

const money = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function shareResult(s: ShareLine): ShareResult {
  if (s.price == null || !(s.shares > 0)) return { symbol: s.symbol, value: null, counted: 0, fullValueToBeSafe: false };
  const value = s.shares * s.price;
  if (s.intent === "trade") return { symbol: s.symbol, value, counted: value, fullValueToBeSafe: false };
  const pct = s.zakatablePct;
  if (pct == null || !Number.isFinite(pct)) return { symbol: s.symbol, value, counted: value, fullValueToBeSafe: true };
  return { symbol: s.symbol, value, counted: (value * Math.min(100, Math.max(0, pct))) / 100, fullValueToBeSafe: false };
}

export function calculate(input: ZakatInput): ZakatResult {
  const shares = input.shares.map(shareResult);
  const sharesCounted = shares.reduce((sum, s) => sum + s.counted, 0);
  const gold = money(input.goldTola) * money(input.goldPricePerTola);
  const silver = money(input.silverTola) * money(input.silverPricePerTola);
  const parts = [
    { label: "Cash and bank balances", amount: money(input.cash) },
    { label: "Gold", amount: gold },
    { label: "Silver", amount: silver },
    { label: "Shares", amount: sharesCounted },
    { label: "Other investments", amount: money(input.otherInvestments) },
    { label: "Money owed to you", amount: money(input.owedToYou) },
    { label: "Business stock for sale", amount: money(input.businessStock) },
  ];
  const assets = parts.reduce((sum, p) => sum + p.amount, 0);
  const debts = Math.min(money(input.debts), assets);
  const net = assets - debts;
  const price = input.nisab === "gold" ? money(input.goldPricePerTola) : money(input.silverPricePerTola);
  const nisabValue = price > 0 ? NISAB_TOLA[input.nisab] * price : null;
  const aboveNisab = nisabValue == null ? null : net >= nisabValue;
  const zakat = aboveNisab ? net * RATE : 0;
  const alreadyDeducted = Math.min(money(input.alreadyDeducted), zakat);
  return {
    parts,
    shares,
    assets,
    debts,
    net,
    nisabValue,
    aboveNisab,
    zakat,
    alreadyDeducted,
    toPay: zakat - alreadyDeducted,
    unpriced: input.shares.filter((s) => s.price == null && s.shares > 0).map((s) => s.symbol),
  };
}

/** "1,23,456.7" or "1 234" typed by a person -> a number (0 if empty or not a number). */
export function parseAmount(text: string): number {
  const n = Number(text.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
