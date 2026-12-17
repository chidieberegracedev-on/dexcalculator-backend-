import test from "node:test";
import assert from "node:assert/strict";
import { generateMoneyInsights, selectDailyMoneyBrief } from "../../src/server/money-manager-insights.js";

const asOf = "2026-12-14"; // Monday
const base = {
  asOf,
  subscriptions: [{
    id: "sub-1", name: "Video Stream", amount: 12, cycle: "monthly" as const,
    nextDueOn: "2026-12-16", lastUsedOn: "2026-11-01", createdOn: "2026-01-01", status: "active" as const,
  }],
  monthlyBudget: 1000,
  spentMonthToDate: 1200,
  previousBudgetPace: 0.7,
  goals: [
    { id: "goal-1", name: "Emergency fund", createdOn: "2026-06-01", targetAmount: 1000, savedAmount: 250, progress: 0.25, targetDate: "2027-01-01", expectedProgress: 0.5 },
    { id: "goal-2", name: "Laptop", createdOn: "2026-01-01", targetAmount: 500, savedAmount: 500, progress: 1, targetDate: "2026-12-01" },
  ],
  categorySpikes: [{ categoryId: "cat-1", categoryName: "Dining", currentMonthTotal: 130, fourWeekMedian: 100 }],
  cushionMonths: 0.6,
  lastTransactionOn: "2026-12-10",
};

test("deterministic rules generate the catalogue types without a model", () => {
  const first = generateMoneyInsights(base);
  const second = generateMoneyInsights(base);
  assert.deepEqual(first, second);
  const kinds = new Set(first.map((insight) => insight.kind));
  for (const kind of [
    "subscription_unused", "subscription_due_soon", "budget_pace", "goal_behind",
    "goal_reached", "category_spike", "low_cushion", "weekly_summary", "data_gap",
  ]) assert.ok(kinds.has(kind), "missing " + kind);
  assert.equal(first.filter((insight) => insight.kind === "budget_pace").length, 2);
});

test("unused subscription impact is its annualised recurring cost", () => {
  const insight = generateMoneyInsights(base).find((item) => item.kind === "subscription_unused");
  assert.equal(insight?.impact_amount, 144);
  assert.equal((insight?.data as any).days_unused, 43);
});

test("cancelled subscriptions do not create reminders or savings prompts", () => {
  const result = generateMoneyInsights({
    asOf, subscriptions: [{ ...base.subscriptions[0]!, status: "cancelled" }],
  });
  assert.equal(result.some((item) => item.kind.startsWith("subscription_")), false);
});

test("budget thresholds only fire when the pace crosses them (or initial state is already over)", () => {
  const unchanged = generateMoneyInsights({ asOf, monthlyBudget: 1000, spentMonthToDate: 1200, previousBudgetPace: 1.1 });
  assert.equal(unchanged.some((item) => item.kind === "budget_pace"), false);
  const initial = generateMoneyInsights({ asOf, monthlyBudget: 1000, spentMonthToDate: 1200 });
  assert.equal(initial.filter((item) => item.kind === "budget_pace").length, 2);
});

test("category spike triggers at exactly 30% over the four-week median", () => {
  const insights = generateMoneyInsights({
    asOf, categorySpikes: [{ categoryId: "c", categoryName: "Food", currentMonthTotal: "130.00", fourWeekMedian: "100.00" }],
  });
  assert.equal(insights[0]?.kind, "category_spike");
  assert.equal((insights[0]?.data as any).increase_percent, 30);
});

test("daily brief is sorted by severity and capped at three", () => {
  const insights = generateMoneyInsights(base);
  const brief = selectDailyMoneyBrief(insights, 10);
  assert.equal(brief.length, 3);
  assert.deepEqual(brief.map((item) => item.severity), ["warning", "warning", "warning"]);
  assert.equal(selectDailyMoneyBrief(insights, 0).length, 0);
});

test("invalid input date is rejected", () => {
  assert.throws(() => generateMoneyInsights({ asOf: "2026-02-30" }), /INVALID_AS_OF_DATE/);
});
