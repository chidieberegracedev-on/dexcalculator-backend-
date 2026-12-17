/**
 * Pure, deterministic Money Manager insight rules.
 * No model calls, persistence, or ambient clock access: callers supply asOf.
 */
import { moneyDateDaysBetween, moneyDateEpoch, moneyToMinorUnits } from "./money-manager-scoring.js";

export type MoneyInsightSeverity = "info" | "tip" | "warning" | "celebrate";
export type MoneyInsightDraft = {
  kind: string;
  severity: MoneyInsightSeverity;
  title: string;
  body: string;
  data: Record<string, unknown>;
  impact_amount: number | null;
  dedupe_key: string;
  generated_for: string;
  expires_at: string;
};
export type MoneyInsightInput = {
  asOf: string;
  subscriptions?: Array<{
    id: string; name: string; amount: number | string; cycle: "weekly" | "monthly" | "yearly";
    nextDueOn: string; lastUsedOn: string | null; createdOn: string; status?: "active" | "cancelled";
  }>;
  monthlyBudget?: number | string | null;
  spentMonthToDate?: number | string;
  previousBudgetPace?: number | null;
  goals?: Array<{
    id: string; name: string; createdOn: string; progress: number; targetAmount: number | string;
    savedAmount: number | string; targetDate: string | null; expectedProgress?: number;
  }>;
  categorySpikes?: Array<{
    categoryId: string; categoryName: string; currentMonthTotal: number | string; fourWeekMedian: number | string;
  }>;
  cushionMonths?: number | null;
  lastTransactionOn?: string | null;
};

const DAY_MS = 86_400_000;
const SEVERITY_ORDER: Record<MoneyInsightSeverity, number> = { warning: 4, celebrate: 3, tip: 2, info: 1 };
const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));
const validDate = (value: string): boolean => moneyDateEpoch(value) !== null;
const datePlusDays = (date: string, days: number): string => {
  const epoch = moneyDateEpoch(date);
  if (epoch === null) throw new Error("INVALID_INSIGHT_DATE");
  return new Date(epoch + days * DAY_MS).toISOString().slice(0, 10);
};
const minorToMajor = (value: number): number => value / 100;
function monthlyCents(amount: number | string, cycle: "weekly" | "monthly" | "yearly"): number {
  const cents = Math.max(0, moneyToMinorUnits(amount));
  if (cycle === "weekly") return Math.round(cents * 52 / 12);
  if (cycle === "yearly") return Math.round(cents / 12);
  return cents;
}
function yearlyCents(amount: number | string, cycle: "weekly" | "monthly" | "yearly"): number {
  return monthlyCents(amount, cycle) * 12;
}
function daysInMonth(date: string): number {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month!, 0)).getUTCDate();
}
function budgetPace(input: MoneyInsightInput): number | null {
  if (input.monthlyBudget === undefined || input.monthlyBudget === null) return null;
  const budget = Math.max(0, moneyToMinorUnits(input.monthlyBudget));
  const spent = Math.max(0, moneyToMinorUnits(input.spentMonthToDate ?? 0));
  const day = Number(input.asOf.slice(8, 10));
  const expected = budget * day / daysInMonth(input.asOf);
  if (expected === 0) return spent === 0 ? 0 : Number.POSITIVE_INFINITY;
  return spent / expected;
}
function createInsight(
  asOf: string, daysValid: number, data: Omit<MoneyInsightDraft, "generated_for" | "expires_at">,
): MoneyInsightDraft {
  return { ...data, generated_for: asOf, expires_at: new Date(moneyDateEpoch(asOf)! + daysValid * DAY_MS).toISOString() };
}

export function generateMoneyInsights(input: MoneyInsightInput): MoneyInsightDraft[] {
  if (!validDate(input.asOf)) throw new Error("INVALID_AS_OF_DATE");
  const insights: MoneyInsightDraft[] = [];

  for (const subscription of input.subscriptions ?? []) {
    if (subscription.status === "cancelled") continue;
    const yearlyCostCents = yearlyCents(subscription.amount, subscription.cycle);
    const lastUsedOn = subscription.lastUsedOn ?? subscription.createdOn;
    if (validDate(lastUsedOn) && moneyDateDaysBetween(lastUsedOn, input.asOf) > 30) {
      const daysUnused = moneyDateDaysBetween(lastUsedOn, input.asOf);
      insights.push(createInsight(input.asOf, 14, {
        kind: "subscription_unused", severity: "tip",
        title: "A subscription may be going unused",
        body: subscription.name + " has not been used for " + daysUnused + " days. Reviewing it could free up money.",
        data: { subscription_id: subscription.id, name: subscription.name, last_used_on: lastUsedOn, days_unused: daysUnused, yearly_cost: minorToMajor(yearlyCostCents) },
        impact_amount: minorToMajor(yearlyCostCents),
        dedupe_key: "subscription_unused:" + subscription.id + ":" + lastUsedOn,
      }));
    }
    if (validDate(subscription.nextDueOn)) {
      const daysUntilDue = moneyDateDaysBetween(input.asOf, subscription.nextDueOn);
      if (daysUntilDue >= 0 && daysUntilDue <= 3) {
        insights.push(createInsight(input.asOf, 4, {
          kind: "subscription_due_soon", severity: "info",
          title: "A subscription is due soon",
          body: subscription.name + " is due in " + daysUntilDue + (daysUntilDue === 1 ? " day." : " days."),
          data: { subscription_id: subscription.id, name: subscription.name, next_due_on: subscription.nextDueOn, days_until_due: daysUntilDue, amount: Number(moneyToMinorUnits(subscription.amount)) / 100, cycle: subscription.cycle },
          impact_amount: minorToMajor(yearlyCostCents),
          dedupe_key: "subscription_due_soon:" + subscription.id + ":" + subscription.nextDueOn,
        }));
      }
    }
  }

  const pace = budgetPace(input);
  if (pace !== null) {
    const previous = input.previousBudgetPace;
    const thresholds = [0.8, 1.0] as const;
    for (const threshold of thresholds) {
      const crossed = previous === undefined || previous === null
        ? pace >= threshold
        : previous < threshold && pace >= threshold;
      if (!crossed) continue;
      const overBudget = threshold === 1;
      const pct = Math.round(pace * 100);
      const budgetCents = Math.max(0, moneyToMinorUnits(input.monthlyBudget!));
      const spentCents = Math.max(0, moneyToMinorUnits(input.spentMonthToDate ?? 0));
      insights.push(createInsight(input.asOf, 7, {
        kind: "budget_pace", severity: overBudget ? "warning" : "tip",
        title: overBudget ? "You have passed your monthly budget" : "Your budget is getting close",
        body: "You have used " + pct + "% of the expected budget pace this month.",
        data: { pace, threshold, spent_month_to_date: minorToMajor(spentCents), monthly_budget: minorToMajor(budgetCents), as_of: input.asOf },
        impact_amount: null,
        dedupe_key: "budget_pace:" + input.asOf.slice(0, 7) + ":" + threshold,
      }));
    }
  }

  for (const goal of input.goals ?? []) {
    const progress = clamp(Number(goal.progress));
    const target = Math.max(0, moneyToMinorUnits(goal.targetAmount));
    const saved = moneyToMinorUnits(goal.savedAmount);
    if (progress >= 1 || (target > 0 && saved >= target)) {
      insights.push(createInsight(input.asOf, 30, {
        kind: "goal_reached", severity: "celebrate",
        title: "You reached a savings goal",
        body: "You have reached " + goal.name + ". Well done.",
        data: { goal_id: goal.id, name: goal.name, progress: 1, target_amount: minorToMajor(target), saved_amount: minorToMajor(saved) },
        impact_amount: null,
        dedupe_key: "goal_reached:" + goal.id,
      }));
    } else if (goal.targetDate && validDate(goal.targetDate)) {
      const expected = goal.expectedProgress ?? (
        moneyDateDaysBetween(goal.createdOn ?? input.asOf, goal.targetDate) > 0
          ? clamp(moneyDateDaysBetween(goal.createdOn ?? input.asOf, input.asOf) / moneyDateDaysBetween(goal.createdOn ?? input.asOf, goal.targetDate))
          : 0
      );
      if (progress < expected) {
        insights.push(createInsight(input.asOf, 14, {
          kind: "goal_behind", severity: "warning",
          title: "A goal is behind its target pace",
          body: goal.name + " is " + Math.round(progress * 100) + "% complete, below its expected pace of " + Math.round(expected * 100) + "%.",
          data: { goal_id: goal.id, name: goal.name, progress, expected_progress: expected, target_date: goal.targetDate, remaining_amount: minorToMajor(Math.max(0, target - saved)) },
          impact_amount: null,
          dedupe_key: "goal_behind:" + goal.id + ":" + goal.targetDate,
        }));
      }
    }
  }

  for (const category of input.categorySpikes ?? []) {
    const current = Math.max(0, moneyToMinorUnits(category.currentMonthTotal));
    const median = Math.max(0, moneyToMinorUnits(category.fourWeekMedian));
    if (median > 0 && current >= median * 1.3) {
      const increasePct = Math.round((current / median - 1) * 100);
      insights.push(createInsight(input.asOf, 14, {
        kind: "category_spike", severity: "warning",
        title: "Spending is up in " + category.categoryName,
        body: "This month's " + category.categoryName + " spending is " + increasePct + "% above its four-week median.",
        data: { category_id: category.categoryId, category_name: category.categoryName, current_month_total: minorToMajor(current), four_week_median: minorToMajor(median), increase_percent: increasePct },
        impact_amount: minorToMajor((current - median) * 12),
        dedupe_key: "category_spike:" + category.categoryId + ":" + input.asOf.slice(0, 7),
      }));
    }
  }

  if (input.cushionMonths !== undefined && input.cushionMonths !== null
    && Number.isFinite(input.cushionMonths) && input.cushionMonths < 1) {
    insights.push(createInsight(input.asOf, 7, {
      kind: "low_cushion", severity: "warning",
      title: "Your savings cushion is under one month",
      body: "Your savings accounts currently cover about " + input.cushionMonths.toFixed(1) + " months of recorded spending.",
      data: { cushion_months: input.cushionMonths, threshold_months: 1 },
      impact_amount: null,
      dedupe_key: "low_cushion:" + input.asOf,
    }));
  }

  const weekday = new Date(moneyDateEpoch(input.asOf)!).getUTCDay();
  if (weekday === 1) {
    insights.push(createInsight(input.asOf, 7, {
      kind: "weekly_summary", severity: "info",
      title: "Your weekly money summary is ready",
      body: "Take a moment to review your income, spending, budget and goals from the past week.",
      data: { week_start: datePlusDays(input.asOf, -6), week_end: input.asOf },
      impact_amount: null,
      dedupe_key: "weekly_summary:" + input.asOf,
    }));
  }

  if (input.lastTransactionOn && validDate(input.lastTransactionOn)) {
    const gapDays = moneyDateDaysBetween(input.lastTransactionOn, input.asOf);
    if (gapDays >= 3) {
      insights.push(createInsight(input.asOf, 3, {
        kind: "data_gap", severity: "tip",
        title: "It has been a few days since your last transaction",
        body: "Your last recorded transaction was " + gapDays + " days ago. Log a recent expense or income to keep your picture current.",
        data: { last_transaction_on: input.lastTransactionOn, days_since_last_transaction: gapDays, action: "log_now" },
        impact_amount: null,
        dedupe_key: "data_gap:" + input.lastTransactionOn,
      }));
    }
  }

  return insights.sort((a, b) =>
    SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity]
    || (b.impact_amount ?? 0) - (a.impact_amount ?? 0)
    || a.dedupe_key.localeCompare(b.dedupe_key));
}

export function selectDailyMoneyBrief(insights: readonly MoneyInsightDraft[], maximum = 3): MoneyInsightDraft[] {
  const cap = Math.max(0, Math.min(3, Math.floor(maximum)));
  return [...insights].sort((a, b) =>
    SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity]
    || (b.impact_amount ?? 0) - (a.impact_amount ?? 0)
    || a.dedupe_key.localeCompare(b.dedupe_key)).slice(0, cap);
}
