/**
 * Pure Money Score v1 implementation. All inputs are already scoped to one user.
 * Money is converted to integer minor units before aggregation; only ratios/scores
 * use floating-point arithmetic. Dates are ISO calendar dates and use UTC math.
 */
export type MoneyScoreConfidence = "low" | "medium" | "high";
export type MoneyScoreTransaction = {
  amount: number | string;
  kind: "income" | "expense";
  occurredOn: string;
  categorySystemKey?: string | null;
};
export type MoneyScoreAccount = { type: string; balance: number | string };
export type MoneyScoreGoal = {
  targetAmount: number | string;
  savedAmount: number | string;
  createdOn: string;
  targetDate: string | null;
};
export type MoneyScoreSubscription = {
  amount: number | string;
  cycle: "weekly" | "monthly" | "yearly";
  status?: "active" | "cancelled";
  lastUsedOn: string | null;
  createdOn: string;
};
export type MoneyScoreComponent = {
  key: "savings_rate" | "cushion" | "budget_pace" | "goals" | "subscription_load" | "debt_load";
  score: number | null;
  weight: number;
  value: Record<string, number | string | null>;
  explanation: string;
  top_action: string;
};
export type MoneyScoreResult = {
  score: number | null;
  confidence: MoneyScoreConfidence;
  ruleset_version: 1;
  window: { start: string; end: string; days: number; transaction_count: number };
  components: MoneyScoreComponent[];
  confidence_message: string | null;
};

const DAY_MS = 86_400_000;
const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));
const roundScore = (value: number): number => Math.round(clamp(value / 100, 0, 1) * 100);

export function moneyDateEpoch(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const epoch = Date.parse(date + "T00:00:00.000Z");
  if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 10) !== date) return null;
  return epoch;
}

export function moneyDateDaysBetween(from: string, to: string): number {
  const start = moneyDateEpoch(from);
  const end = moneyDateEpoch(to);
  if (start === null || end === null) return 0;
  return Math.trunc((end - start) / DAY_MS);
}

/** Convert numeric(18,2) transport values to exact integer minor units. */
export function moneyToMinorUnits(value: number | string): number {
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("INVALID_MONEY_AMOUNT");
  const raw = typeof value === "number" ? value.toFixed(2) : value.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) throw new Error("INVALID_MONEY_AMOUNT");
  const whole = Number(match[2]);
  const fraction = Number((match[3] ?? "").padEnd(2, "0"));
  const cents = whole * 100 + fraction;
  if (!Number.isSafeInteger(cents)) throw new Error("MONEY_AMOUNT_OUT_OF_RANGE");
  return match[1] === "-" ? -cents : cents;
}

function fromMinorUnits(value: number): number {
  return value / 100;
}
function monthStart(date: string): string {
  return date.slice(0, 8) + "01";
}
function daysInCalendarMonth(date: string): number {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month!, 0)).getUTCDate();
}
function elapsedShare(createdOn: string, targetDate: string, asOf: string): number {
  const start = moneyDateEpoch(createdOn);
  const deadline = moneyDateEpoch(targetDate);
  const now = moneyDateEpoch(asOf);
  if (start === null || deadline === null || now === null) return 0;
  if (deadline <= start) return now >= deadline ? 1 : 0;
  return clamp((now - start) / (deadline - start));
}
function monthlySubscriptionCents(subscription: MoneyScoreSubscription): number {
  const amount = Math.max(0, moneyToMinorUnits(subscription.amount));
  if (subscription.cycle === "weekly") return Math.round(amount * 52 / 12);
  if (subscription.cycle === "yearly") return Math.round(amount / 12);
  return amount;
}
function yearlySubscriptionCents(subscription: MoneyScoreSubscription): number {
  return monthlySubscriptionCents(subscription) * 12;
}
function safeDate(date: string): boolean {
  return moneyDateEpoch(date) !== null;
}

export type MoneyScoreInput = {
  asOf: string;
  transactions: MoneyScoreTransaction[];
  accounts: MoneyScoreAccount[];
  monthlyBudget?: number | string | null;
  goals?: MoneyScoreGoal[];
  subscriptions?: MoneyScoreSubscription[];
  hasDebtCategory?: boolean;
};

export function calculateMoneyScore(input: MoneyScoreInput): MoneyScoreResult {
  if (!safeDate(input.asOf)) throw new Error("INVALID_AS_OF_DATE");
  const validTransactions = input.transactions.filter((row) =>
    safeDate(row.occurredOn) && moneyDateEpoch(row.occurredOn)! <= moneyDateEpoch(input.asOf)!);
  const earliest = validTransactions.reduce<string | null>(
    (min, row) => min === null || row.occurredOn < min ? row.occurredOn : min, null);
  const ninetyDayStartEpoch = moneyDateEpoch(input.asOf)! - 89 * DAY_MS;
  const ninetyDayStart = new Date(ninetyDayStartEpoch).toISOString().slice(0, 10);
  const windowStart = earliest && earliest > ninetyDayStart ? earliest : ninetyDayStart;
  const days = moneyDateDaysBetween(windowStart, input.asOf) + 1;
  const windowTransactions = validTransactions.filter((row) =>
    row.occurredOn >= windowStart && row.occurredOn <= input.asOf);
  const transactionCount = windowTransactions.length;
  const confidence: MoneyScoreConfidence = days < 14 || transactionCount < 10
    ? "low" : days < 60 ? "medium" : "high";

  let incomeCents = 0;
  let spentCents = 0;
  let debtSpentCents = 0;
  for (const row of windowTransactions) {
    const amount = Math.max(0, moneyToMinorUnits(row.amount));
    if (row.kind === "income") incomeCents += amount;
    else {
      spentCents += amount;
      if (row.categorySystemKey === "debt") debtSpentCents += amount;
    }
  }

  const components: MoneyScoreComponent[] = [];
  const add = (component: MoneyScoreComponent): void => { components.push(component); };

  if (incomeCents > 0) {
    const rate = (incomeCents - spentCents) / incomeCents;
    const score = roundScore(clamp(rate / 0.2) * 100);
    add({
      key: "savings_rate", score, weight: 30,
      value: { rate, income: fromMinorUnits(incomeCents), spent: fromMinorUnits(spentCents) },
      explanation: "This measures the share of recorded income left after spending in the score window.",
      top_action: rate < 0.2 ? "Review one flexible spending category and choose a realistic amount to keep." : "Keep the saving pattern that is working.",
    });
  } else {
    add({
      key: "savings_rate", score: null, weight: 30,
      value: { rate: null, income: 0, spent: fromMinorUnits(spentCents) },
      explanation: "Not scored because there is no recorded income in this window.",
      top_action: "Record income to make this component measurable.",
    });
  }

  const savingsBalanceCents = input.accounts
    .filter((account) => account.type === "savings")
    .reduce((sum, account) => sum + moneyToMinorUnits(account.balance), 0);
  const monthlySpendCents = days > 0 ? spentCents * 30.4 / days : 0;
  if (monthlySpendCents > 0) {
    const months = Math.max(0, savingsBalanceCents) / monthlySpendCents;
    const score = months <= 1 ? months * 30
      : months <= 3 ? 30 + ((months - 1) / 2) * 40
        : months < 6 ? 70 + ((months - 3) / 3) * 30 : 100;
    add({
      key: "cushion", score: roundScore(score), weight: 20,
      value: { months, savings_balance: fromMinorUnits(savingsBalanceCents), monthly_spend: fromMinorUnits(Math.round(monthlySpendCents)) },
      explanation: "This estimates how many months of recorded spending your savings accounts could cover.",
      top_action: months < 3 ? "Build a small, separate cash buffer before increasing optional commitments." : "Protect the savings buffer and replenish it after planned withdrawals.",
    });
  } else {
    add({
      key: "cushion", score: null, weight: 20,
      value: { months: null, savings_balance: fromMinorUnits(savingsBalanceCents), monthly_spend: 0 },
      explanation: "Not scored because there is no recorded spending to estimate a monthly burn rate.",
      top_action: "Record normal expenses to calculate a useful cash cushion.",
    });
  }

  if (input.monthlyBudget !== undefined && input.monthlyBudget !== null) {
    const budgetCents = Math.max(0, moneyToMinorUnits(input.monthlyBudget));
    const monthTransactions = windowTransactions.filter((row) =>
      row.kind === "expense" && row.occurredOn >= monthStart(input.asOf));
    const monthSpentCents = monthTransactions.reduce((sum, row) => sum + Math.max(0, moneyToMinorUnits(row.amount)), 0);
    const dayOfMonth = Number(input.asOf.slice(8, 10));
    const expectedSpendCents = budgetCents * dayOfMonth / daysInCalendarMonth(input.asOf);
    const pace = expectedSpendCents === 0 ? (monthSpentCents === 0 ? 0 : Number.POSITIVE_INFINITY)
      : monthSpentCents / expectedSpendCents;
    const score = pace <= 1 ? 100 : clamp(1 - (pace - 1) / 0.5) * 100;
    add({
      key: "budget_pace", score: roundScore(score), weight: 15,
      value: { pace: Number.isFinite(pace) ? pace : null, spent_month_to_date: fromMinorUnits(monthSpentCents), budget: fromMinorUnits(budgetCents) },
      explanation: "This compares month-to-date spending with the budget amount expected by today.",
      top_action: pace > 1 ? "Pause optional spending and review what remains in the monthly budget." : "Keep checking the pace before the end of the month.",
    });
  }

  const goals = input.goals ?? [];
  if (goals.length > 0) {
    const goalScores = goals.map((goal) => {
      const target = Math.max(0, moneyToMinorUnits(goal.targetAmount));
      const saved = moneyToMinorUnits(goal.savedAmount);
      const progress = target > 0 ? clamp(saved / target) : 0;
      if (progress >= 1) return 100;
      if (!goal.targetDate) return 40 + 60 * progress;
      const expected = elapsedShare(goal.createdOn, goal.targetDate, input.asOf);
      return clamp(progress / Math.max(expected, 0.05)) * 100;
    });
    const average = goalScores.reduce((sum, score) => sum + score, 0) / goalScores.length;
    const averageProgress = goals.reduce((sum, goal) => {
      const target = Math.max(0, moneyToMinorUnits(goal.targetAmount));
      return sum + (target > 0 ? clamp(moneyToMinorUnits(goal.savedAmount) / target) : 0);
    }, 0) / goals.length;
    add({
      key: "goals", score: roundScore(average), weight: 15,
      value: { goal_count: goals.length, average_progress: averageProgress },
      explanation: "This compares progress on each goal with its target or expected deadline pace.",
      top_action: averageProgress < 1 ? "Choose one goal contribution that fits the current budget." : "Celebrate the completed goals and set the next priority.",
    });
  }

  const activeSubscriptions = (input.subscriptions ?? []).filter((row) => row.status !== "cancelled");
  if (activeSubscriptions.length > 0 && incomeCents > 0) {
    const monthlySubTotalCents = activeSubscriptions.reduce((sum, row) => sum + monthlySubscriptionCents(row), 0);
    const totalYearlyCents = activeSubscriptions.reduce((sum, row) => sum + yearlySubscriptionCents(row), 0);
    const flaggedYearlyCents = activeSubscriptions.reduce((sum, row) => {
      const lastUsed = row.lastUsedOn ?? row.createdOn;
      const age = safeDate(lastUsed) ? moneyDateDaysBetween(lastUsed, input.asOf) : 0;
      return sum + (age > 30 ? yearlySubscriptionCents(row) : 0);
    }, 0);
    const averageMonthlyIncomeCents = incomeCents * 30.4 / days;
    const share = monthlySubTotalCents / averageMonthlyIncomeCents;
    const flaggedShare = totalYearlyCents > 0 ? flaggedYearlyCents / totalYearlyCents : 0;
    const score = Math.max(0, clamp(1 - share / 0.15) * 100 - 30 * flaggedShare);
    add({
      key: "subscription_load", score: roundScore(score), weight: 10,
      value: {
        monthly_cost: fromMinorUnits(monthlySubTotalCents),
        average_monthly_income: fromMinorUnits(Math.round(averageMonthlyIncomeCents)),
        share, flagged_yearly_cost: fromMinorUnits(flaggedYearlyCents), total_yearly_cost: fromMinorUnits(totalYearlyCents),
      },
      explanation: "This compares recurring subscription costs with average monthly income and accounts for rarely used subscriptions.",
      top_action: flaggedYearlyCents > 0 ? "Review subscriptions that have not been used for more than 30 days." : "Check that each recurring subscription still earns its place in your budget.",
    });
  } else if (activeSubscriptions.length > 0) {
    add({
      key: "subscription_load", score: null, weight: 10,
      value: { monthly_cost: fromMinorUnits(activeSubscriptions.reduce((sum, row) => sum + monthlySubscriptionCents(row), 0)), average_monthly_income: 0, share: null },
      explanation: "Not scored because there is no recorded income for comparison.",
      top_action: "Record income before comparing recurring costs with income.",
    });
  }

  const hasDebtCategory = input.hasDebtCategory === true
    || windowTransactions.some((row) => row.categorySystemKey === "debt");
  if (hasDebtCategory && incomeCents > 0) {
    const ratio = debtSpentCents / incomeCents;
    const score = ratio <= 0.05 ? 100 : ratio >= 0.30 ? 0 : ((0.30 - ratio) / 0.25) * 100;
    add({
      key: "debt_load", score: roundScore(score), weight: 10,
      value: { ratio, debt_spent: fromMinorUnits(debtSpentCents), income: fromMinorUnits(incomeCents) },
      explanation: "This compares spending recorded in the Debt category with recorded income.",
      top_action: ratio > 0.05 ? "Review the debt payment plan and avoid adding new borrowing." : "Keep debt payments within the current manageable level.",
    });
  } else if (hasDebtCategory) {
    add({
      key: "debt_load", score: null, weight: 10,
      value: { ratio: null, debt_spent: fromMinorUnits(debtSpentCents), income: 0 },
      explanation: "Not scored because there is no recorded income for comparison.",
      top_action: "Record income to make debt load measurable.",
    });
  }

  const applicable = components.filter((item) => item.score !== null);
  const applicableWeight = applicable.reduce((sum, item) => sum + item.weight, 0);
  const calculated = applicableWeight > 0
    ? Math.round(applicable.reduce((sum, item) => sum + item.weight * item.score!, 0) / applicableWeight)
    : null;
  const score = confidence === "low" ? null : calculated;
  const confidenceMessage = confidence === "low"
    ? (days < 14 ? "Building your score: at least 14 days of history are needed." : "Building your score: at least 10 transactions are needed.")
    : null;

  const visibleComponents = confidence === "low"
    ? components.map((component) => ({ ...component, score: null }))
    : components;

  return {
    score,
    confidence,
    ruleset_version: 1,
    window: { start: windowStart, end: input.asOf, days, transaction_count: transactionCount },
    components: visibleComponents,
    confidence_message: confidenceMessage,
  };
}
