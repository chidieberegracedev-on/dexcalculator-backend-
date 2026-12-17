import test from "node:test";
import assert from "node:assert/strict";
import { calculateMoneyScore, moneyDateDaysBetween, moneyToMinorUnits } from "../../src/server/money-manager-scoring.js";

const asOf = "2026-12-17";
function dateBefore(days: number): string {
  return new Date(Date.parse(asOf + "T00:00:00Z") - days * 86_400_000).toISOString().slice(0, 10);
}
function transactionSet(income: number, expenseAmounts: number[], startDaysAgo = 89) {
  const rows: Array<{ amount: number; kind: "income" | "expense"; occurredOn: string }> = [{ amount: income, kind: "income", occurredOn: dateBefore(startDaysAgo) }];
  expenseAmounts.forEach((amount, index) => rows.push({
    amount, kind: "expense" as const, occurredOn: dateBefore(Math.max(0, startDaysAgo - index * 3)),
  }));
  return rows;
}
const tenExpenseAmounts = [100, 100, 100, 75, 75, 75, 75, 75, 75];

test("golden: empty account has low confidence and no displayed score", () => {
  const result = calculateMoneyScore({ asOf, transactions: [], accounts: [] });
  assert.equal(result.confidence, "low");
  assert.equal(result.score, null);
  assert.ok(result.components.every((component) => component.score === null));
  assert.equal(result.window.transaction_count, 0);
  assert.match(result.confidence_message ?? "", /10 transactions/);
});

test("golden: 25% savings rate and six-month cushion score 100 when other components do not apply", () => {
  const result = calculateMoneyScore({
    asOf,
    transactions: transactionSet(1000, tenExpenseAmounts),
    accounts: [{ type: "savings", balance: 1520 }],
  });
  assert.equal(result.confidence, "high");
  assert.equal(result.components.find((part) => part.key === "savings_rate")?.score, 100);
  assert.equal(result.components.find((part) => part.key === "cushion")?.score, 100);
  assert.equal(result.score, 100);
});

test("golden: spending equal to recorded income yields a zero savings-rate component", () => {
  const result = calculateMoneyScore({
    asOf, transactions: transactionSet(900, Array(9).fill(100)), accounts: [],
  });
  assert.equal(result.components.find((part) => part.key === "savings_rate")?.score, 0);
});

test("golden: budget pace 1.25 yields a budget component score of 50", () => {
  const monthRows = [
    { amount: 1000, kind: "income" as const, occurredOn: "2026-12-03" },
    ...Array.from({ length: 8 }, (_, index) => ({
      amount: 76.16, kind: "expense" as const, occurredOn: dateBefore(Math.max(0, 14 - index)),
    })),
    { amount: 76.20, kind: "expense" as const, occurredOn: asOf },
  ];
  const result = calculateMoneyScore({
    asOf, transactions: monthRows, accounts: [], monthlyBudget: 1000,
  });
  assert.equal(result.components.find((part) => part.key === "budget_pace")?.score, 50);
});

test("golden: goal at 25% progress halfway through its deadline scores 50", () => {
  const result = calculateMoneyScore({
    asOf,
    transactions: transactionSet(1000, tenExpenseAmounts),
    accounts: [],
    goals: [{ targetAmount: 1000, savedAmount: 250, createdOn: "2026-09-18", targetDate: "2027-03-17" }],
  });
  assert.equal(result.components.find((part) => part.key === "goals")?.score, 50);
});

test("edge: no income excludes savings and debt components rather than dividing by zero", () => {
  const result = calculateMoneyScore({
    asOf,
    transactions: transactionSet(0, Array(9).fill(100)),
    accounts: [],
    hasDebtCategory: true,
  });
  assert.equal(result.components.find((part) => part.key === "savings_rate")?.score, null);
  assert.equal(result.components.find((part) => part.key === "debt_load")?.score, null);
});

test("edge: negative savings balance cannot create a positive cushion", () => {
  const result = calculateMoneyScore({
    asOf, transactions: transactionSet(1000, tenExpenseAmounts),
    accounts: [{ type: "savings", balance: -500 }],
  });
  assert.equal(result.components.find((part) => part.key === "cushion")?.score, 0);
});

test("edge: unset budget and no goals leave those components out", () => {
  const result = calculateMoneyScore({
    asOf, transactions: transactionSet(1000, tenExpenseAmounts), accounts: [],
    monthlyBudget: null, goals: [],
  });
  assert.equal(result.components.some((part) => part.key === "budget_pace"), false);
  assert.equal(result.components.some((part) => part.key === "goals"), false);
});

test("edge: fourteen days and ten transactions are enough to leave low confidence", () => {
  const transactions = Array.from({ length: 10 }, (_, index) => ({
    amount: 10, kind: index === 0 ? "income" as const : "expense" as const,
    occurredOn: dateBefore(13 - index),
  }));
  const result = calculateMoneyScore({ asOf, transactions, accounts: [] });
  assert.equal(result.window.days, 14);
  assert.notEqual(result.confidence, "low");
});

test("money values are parsed into minor units and calendar day differences are exact", () => {
  assert.equal(moneyToMinorUnits("123.45"), 12345);
  assert.equal(moneyToMinorUnits("-0.05"), -5);
  assert.equal(moneyDateDaysBetween("2026-12-01", "2026-12-17"), 16);
  assert.throws(() => moneyToMinorUnits("1.234"), /INVALID_MONEY_AMOUNT/);
});
