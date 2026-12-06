import assert from "node:assert/strict";
import test from "node:test";
import { potentialReturn } from "./calc.ts";

const base = { amount: 100000, price: 200, target: 250, dividend: 10, brokeragePct: 0, dividendTaxPct: 0, gainsTaxPct: 0 };

test("gain plus dividend", () => {
  const r = potentialReturn(base);
  assert.equal(r.shares, 500);
  assert.equal(r.gain, 25000);
  assert.equal(r.income, 5000);
  assert.equal(r.totalPct, 30);
});
test("loss is not taxed", () => {
  const r = potentialReturn({ ...base, target: 150, gainsTaxPct: 15, dividend: 0 });
  assert.equal(r.total, -25000);
});
test("costs and taxes", () => {
  const r = potentialReturn({ ...base, brokeragePct: 1, dividendTaxPct: 15, gainsTaxPct: 15 });
  assert.equal(r.shares, 495); // fee is paid out of the same money
  assert.ok(r.cost <= base.amount);
  const gain = 495 * 250 * 0.99 - 495 * 202;
  assert.ok(Math.abs(r.total - (gain * 0.85 + 495 * 8.5)) < 1e-6);
});
test("invalid input", () => {
  for (const bad of [{ price: 0 }, { amount: 100 }, { amount: NaN }, { dividend: -1 }]) assert.equal(potentialReturn({ ...base, ...bad }), null);
});
