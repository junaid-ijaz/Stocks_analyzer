/**
 * Pakistan income tax on salary (Income Tax Ordinance 2001, First Schedule, Part I, Division I).
 * Pure arithmetic, so the page and its tests share it. When a new Finance Act changes the slabs,
 * add its year to YEARS and point CURRENT at it: the page compares it with the year before.
 */

export interface Slab {
  /** Income above this (rupees a year) is taxed at `rate`... */
  from: number;
  /** ...up to this. Null: no upper limit. */
  to: number | null;
  rate: number;
}

export interface TaxYear {
  /** Tax year 2027 runs from 1 July 2026 to 30 June 2027. */
  year: number;
  label: string;
  law: string;
  slabs: Slab[];
  /** Extra tax, as a share of the tax, on taxable income above `above`. */
  surcharge?: { rate: number; above: number };
}

const slabs = (rows: [number, number][]): Slab[] =>
  rows.map(([from, rate], i) => ({ from, to: rows[i + 1]?.[0] ?? null, rate }));

export const YEARS: Record<number, TaxYear> = {
  2026: {
    year: 2026,
    label: "2025-26",
    law: "Finance Act 2025",
    slabs: slabs([[0, 0], [600_000, 0.01], [1_200_000, 0.11], [2_200_000, 0.23], [3_200_000, 0.3], [4_100_000, 0.35]]),
    surcharge: { rate: 0.09, above: 10_000_000 },
  },
  2027: {
    year: 2027,
    label: "2026-27",
    law: "Finance Act 2026",
    slabs: slabs([[0, 0], [600_000, 0.01], [1_200_000, 0.11], [2_200_000, 0.2], [3_200_000, 0.25], [4_100_000, 0.29], [5_600_000, 0.32], [7_000_000, 0.35]]),
  },
};

export const CURRENT = YEARS[2027];
export const PREVIOUS = YEARS[2026];

export interface SlabPart {
  slab: Slab;
  /** Your income that falls in this slab, rupees a year. */
  income: number;
  tax: number;
}

/** How a yearly income fills the slabs, lowest first. Slabs it doesn't reach have income 0. */
export function parts(income: number, year: TaxYear = CURRENT): SlabPart[] {
  return year.slabs.map((slab) => {
    const top = slab.to == null ? income : Math.min(income, slab.to);
    const inSlab = Math.max(0, top - slab.from);
    return { slab, income: inSlab, tax: inSlab * slab.rate };
  });
}

/** Tax for the year on a yearly taxable salary, surcharge included. */
export function yearlyTax(income: number, year: TaxYear = CURRENT): number {
  const tax = parts(income, year).reduce((sum, p) => sum + p.tax, 0);
  const s = year.surcharge;
  return s && income > s.above ? tax * (1 + s.rate) : tax;
}

/** The rate on the next rupee earned. */
export function marginalRate(income: number, year: TaxYear = CURRENT): number {
  const slab = year.slabs.findLast((s) => income >= s.from) ?? year.slabs[0];
  const s = year.surcharge;
  return s && income >= s.above ? slab.rate * (1 + s.rate) : slab.rate;
}

export interface Pay {
  yearly: number;
  tax: number;
  takeHome: number;
  /** Tax as a share of the salary. */
  effective: number;
}

export function pay(yearly: number, year: TaxYear = CURRENT): Pay {
  const income = Math.max(0, yearly);
  const tax = yearlyTax(income, year);
  return { yearly: income, tax, takeHome: income - tax, effective: income > 0 ? tax / income : 0 };
}

/** Tax on a one-off bonus: what it adds to the year's tax. */
export function bonusTax(yearly: number, bonus: number, year: TaxYear = CURRENT): number {
  return yearlyTax(yearly + Math.max(0, bonus), year) - yearlyTax(yearly, year);
}

/** Monthly salaries with a page of their own (/salary-tax/100000): the ones people search for. */
export const POPULAR_MONTHLY = [
  50_000, 60_000, 70_000, 75_000, 80_000, 90_000, 100_000, 110_000, 120_000, 125_000, 150_000, 175_000, 200_000,
  225_000, 250_000, 300_000, 350_000, 400_000, 450_000, 500_000, 600_000, 700_000, 750_000, 800_000, 1_000_000,
];

/** Any whole monthly salary from Rs 1,000 to Rs 1 crore has a page, for shared links. */
export const MONTHLY_LIMITS = { min: 1_000, max: 10_000_000 };

/** "100000" -> 100000; anything else (leading zeros, decimals, out of range) -> null. */
export function parseMonthly(text: string): number | null {
  if (!/^[1-9]\d{3,7}$/.test(text)) return null;
  const n = Number(text);
  return n >= MONTHLY_LIMITS.min && n <= MONTHLY_LIMITS.max ? n : null;
}

/** How people say it in Pakistan: 150000 -> "1.5 lakh", 10000000 -> "1 crore". Null below a lakh. */
export function lakh(n: number): string | null {
  const say = (x: number) => String(Math.round(x * 100) / 100);
  if (n >= 10_000_000) return `${say(n / 10_000_000)} crore`;
  if (n >= 100_000) return `${say(n / 100_000)} lakh`;
  return null;
}

/** Medical allowance is tax-free up to this share of basic salary, when the employer doesn't also pay medical bills. */
export const MEDICAL_EXEMPT_SHARE = 0.1;

/** What a payslip shows, monthly. Everything but `gross` is optional (0 when not given). */
export interface PayslipInput {
  gross: number;
  /** Needed for the medical limit and for a provident fund set as a % of basic. 0: not given. */
  basic: number;
  /** Medical allowance included in gross. */
  medical: number;
  /** The employee's provident fund share: a % of basic, or rupees. */
  pf: { mode: "pct" | "rs"; value: number };
  eobi: number;
  other: number;
}

export interface Payslip {
  gross: number;
  /** The part of the medical allowance that isn't taxed. */
  exemptMedical: number;
  /** Medical allowance given without a basic salary, so its tax-free part can't be worked out. */
  medicalNeedsBasic: boolean;
  /** Provident fund set as a % of basic, without a basic salary. */
  pfNeedsBasic: boolean;
  taxable: number;
  tax: number;
  pf: number;
  eobi: number;
  other: number;
  /** What reaches the bank account: gross less tax and every deduction. */
  inHand: number;
  /** Gross less tax only. */
  takeHome: number;
}

/**
 * A month's pay. Only the medical allowance changes the tax: up to 10% of basic is tax-free.
 * Provident fund (the employee's share), EOBI and other deductions come out of pay after tax.
 */
export function payslip(i: PayslipInput, year: TaxYear = CURRENT): Payslip {
  const gross = Math.max(0, i.gross);
  const basic = Math.max(0, Math.min(i.basic, gross));
  const medical = Math.max(0, Math.min(i.medical, gross));
  const exemptMedical = Math.min(medical, basic * MEDICAL_EXEMPT_SHARE);
  const taxable = gross - exemptMedical;
  const tax = yearlyTax(taxable * 12, year) / 12;
  const pfRaw = i.pf.mode === "pct" ? (basic * Math.min(100, Math.max(0, i.pf.value))) / 100 : Math.max(0, i.pf.value);
  const takeHome = gross - tax;
  // Deductions can't take more than what's left after tax.
  const pf = Math.min(pfRaw, takeHome);
  const eobi = Math.min(Math.max(0, i.eobi), takeHome - pf);
  const other = Math.min(Math.max(0, i.other), takeHome - pf - eobi);
  return {
    gross, exemptMedical, taxable, tax, pf, eobi, other, takeHome,
    medicalNeedsBasic: medical > 0 && basic === 0,
    pfNeedsBasic: i.pf.mode === "pct" && i.pf.value > 0 && basic === 0,
    inHand: takeHome - pf - eobi - other,
  };
}
