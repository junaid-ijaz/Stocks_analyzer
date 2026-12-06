export type CalcInput = { amount: number; price: number; target: number; dividend: number; brokeragePct: number; dividendTaxPct: number; gainsTaxPct: number };

/** Hypothetical result of investing `amount` and selling at `target` after a year. Null if it can't buy one share. */
export function potentialReturn({ amount, price, target, dividend, brokeragePct, dividendTaxPct, gainsTaxPct }: CalcInput) {
  const nums = [amount, price, target, dividend, brokeragePct, dividendTaxPct, gainsTaxPct];
  if (nums.some((n) => !Number.isFinite(n) || n < 0) || price <= 0) return null;
  const fee = brokeragePct / 100;
  const shares = Math.floor(amount / (price * (1 + fee)) + 1e-9); // + 1e-9: rounding must not lose a share
  if (shares < 1) return null;
  const cost = shares * price * (1 + fee);
  const gain = shares * target * (1 - fee) - cost;
  const gainsTax = Math.max(0, gain) * (gainsTaxPct / 100);
  const income = shares * dividend * (1 - dividendTaxPct / 100);
  const total = gain - gainsTax + income;
  return { shares, cost, leftover: amount - cost, gain: gain - gainsTax, income, total, totalPct: (total / cost) * 100 };
}
