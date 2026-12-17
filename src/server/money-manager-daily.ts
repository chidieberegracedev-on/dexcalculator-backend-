/**
 * Deterministic Money Manager daily batch.
 * Service-role access is limited to profiles/ledger reads for opted-in users
 * and writes to money_score_snapshots + money_insights. No model calls occur.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateMoneyScore, moneyDateDaysBetween, moneyDateEpoch, moneyToMinorUnits } from "./money-manager-scoring.js";
import { generateMoneyInsights, selectDailyMoneyBrief } from "./money-manager-insights.js";

type Row = Record<string, any>;
export const MONEY_DAILY_BATCH_SIZE = 100;
export const MONEY_DAILY_DEFAULT_BUDGET_MS = 45_000;
export const MONEY_DAILY_MAX_BUDGET_MS = 50_000;
const DAY_MS = 86_400_000;
const asString = (value: unknown): string => typeof value === "string" ? value : "";
const dateOnly = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const date = value.slice(0, 10);
  return moneyDateEpoch(date) === null ? null : date;
};
const addDays = (date: string, days: number): string =>
  new Date(moneyDateEpoch(date)! + days * DAY_MS).toISOString().slice(0, 10);
const moneyMajor = (value: number): number => Math.round(value) / 100;

export function readMoneyLocalClock(timezoneValue: string, now: Date): { date: string; hour: number } {
  let timezone = timezoneValue || "UTC";
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(now); }
  catch { timezone = "UTC"; }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (kind: string): string => parts.find((item) => item.type === kind)?.value ?? "00";
  return {
    date: part("year") + "-" + part("month") + "-" + part("day"),
    hour: Number(part("hour")),
  };
}

/** Compare current month-to-date spend to a monthlyised median of the 4 prior weekly buckets. */
export function buildCategorySpikeInputs(
  transactions: readonly Row[], categories: readonly Row[], asOf: string,
): Array<{ categoryId: string; categoryName: string; currentMonthTotal: number; fourWeekMedian: number }> {
  const monthStart = asOf.slice(0, 8) + "01";
  const categoryNames = new Map(categories.map((row) => [asString(row.id), asString(row.name)]));
  const totals = new Map<string, number[]>();
  const current = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.kind !== "expense" || tx.deleted_at) continue;
    const id = asString(tx.category_id);
    if (!id) continue;
    const amount = Math.max(0, moneyToMinorUnits(String(tx.amount)));
    const day = dateOnly(tx.occurred_on);
    if (!day) continue;
    if (day >= monthStart && day <= asOf) {
      current.set(id, (current.get(id) ?? 0) + amount);
    }
    const daysAgo = moneyDateDaysBetween(day, asOf);
    if (daysAgo < 1 || daysAgo > 28) continue;
    // Four non-overlapping 7-day periods immediately preceding the as-of date.
    const weekIndex = Math.floor((daysAgo - 1) / 7);
    if (weekIndex < 0 || weekIndex > 3) continue;
    const buckets = totals.get(id) ?? [0, 0, 0, 0];
    buckets[3 - weekIndex] += amount;
    totals.set(id, buckets);
  }
  const result: Array<{ categoryId: string; categoryName: string; currentMonthTotal: number; fourWeekMedian: number }> = [];
  for (const [id, currentCents] of current) {
    const buckets = totals.get(id) ?? [0, 0, 0, 0];
    const sorted = [...buckets].sort((a, b) => a - b);
    const medianWeekly = (sorted[1]! + sorted[2]!) / 2;
    const monthlyisedMedian = Math.round(medianWeekly * 4);
    if (monthlyisedMedian <= 0) continue;
    result.push({
      categoryId: id,
      categoryName: categoryNames.get(id) || "Uncategorised",
      currentMonthTotal: moneyMajor(currentCents),
      fourWeekMedian: moneyMajor(monthlyisedMedian),
    });
  }
  return result;
}

function latestActivityOn(rows: readonly Row[], dateFields: readonly string[], stampFields: readonly string[]): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    for (const field of dateFields) {
      const date = dateOnly(row[field]);
      if (date && (!latest || date > latest)) latest = date;
    }
    for (const field of stampFields) {
      const value = row[field];
      if (typeof value === "string" && Number.isFinite(Date.parse(value))) {
        const date = new Date(value).toISOString().slice(0, 10);
        if (!latest || date > latest) latest = date;
      }
    }
  }
  return latest;
}
function expectedPreviousPace(transactions: readonly Row[], asOf: string, budget: number | string | null): number | null {
  if (budget === null || asOf.slice(8, 10) === "01") return null;
  const budgetCents = Math.max(0, Math.round(Number(budget) * 100));
  const [year, month] = asOf.slice(0, 7).split("-").map(Number);
  const monthDays = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
  const dayBefore = Number(asOf.slice(8, 10)) - 1;
  const spend = transactions.reduce((sum, tx) => {
    const day = dateOnly(tx.occurred_on);
    return tx.kind === "expense" && day && day < asOf
      ? sum + Math.max(0, Math.round(Number(tx.amount) * 100)) : sum;
  }, 0);
  const expected = budgetCents * dayBefore / monthDays;
  if (expected === 0) return spend === 0 ? 0 : null;
  return spend / expected;
}
function groupByUser(rows: readonly Row[]): Map<string, Row[]> {
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const id = asString(row.user_id);
    if (!id) continue;
    const group = grouped.get(id) ?? [];
    group.push(row);
    grouped.set(id, group);
  }
  return grouped;
}
async function readRows(
  db: SupabaseClient, table: string, columns: string, userIds: string[], start?: string, end?: string, maximum = 100_000,
): Promise<Row[]> {
  if (userIds.length === 0) return [];
  const orderColumn = table === "money_account_balances" ? "account_id"
    : table === "money_goal_progress" ? "goal_id" : "id";
  const pageSize = 1000;
  const result: Row[] = [];
  for (let offset = 0; offset <= maximum; offset += pageSize) {
    let query: any = (db as any).from(table).select(columns).in("user_id", userIds);
    if (start) query = query.gte(table === "money_transactions" || table === "money_goal_contributions" ? "occurred_on" : "updated_at", start);
    if (end) query = query.lte(table === "money_transactions" || table === "money_goal_contributions" ? "occurred_on" : "updated_at", end);
    if (["money_transactions", "money_accounts", "money_categories", "money_goals", "money_goal_contributions", "money_subscriptions", "money_checkins"].includes(table)) {
      query = query.is("deleted_at", null);
    }
    query = query.order(orderColumn, { ascending: true }).range(offset, offset + pageSize - 1);
    const { data, error } = await query;
    if (error) throw new Error("MONEY_DAILY_READ_FAILED:" + table);
    const page = Array.isArray(data)
      ? data.filter((row: unknown): row is Row => typeof row === "object" && row !== null && !Array.isArray(row))
      : [];
    if (offset >= maximum && page.length > 0) throw new Error("MONEY_DAILY_ROW_LIMIT_EXCEEDED:" + table);
    result.push(...page);
    if (page.length < pageSize) return result;
  }
  throw new Error("MONEY_DAILY_ROW_LIMIT_EXCEEDED:" + table);
}

async function readPage(
  db: SupabaseClient, profiles: Row[], now: Date,
): Promise<{ processed: number; skipped: number; failed: number }> {
  const eligible = profiles.flatMap((profile) => {
    const userId = asString(profile.user_id);
    const timezone = asString(profile.timezone) || "UTC";
    const clock = readMoneyLocalClock(timezone, now);
    const briefHour = Number(profile.brief_local_hour ?? 7);
    const targetHour = (briefHour + 22) % 24; // exactly two hours before the configured brief hour
    return profile.ai_proactive_enabled === true
      && profile.ai_data_access !== "off"
      && Boolean(profile.ai_access_decided_at)
      && Number.isInteger(briefHour) && briefHour >= 0 && briefHour <= 23
      && clock.hour === targetHour && userId
      ? [{ profile, userId, asOf: clock.date }] : [];
  });
  if (eligible.length === 0) return { processed: 0, skipped: profiles.length, failed: 0 };

  const userIds = eligible.map((item) => item.userId);
  const minStart = eligible.map((item) => addDays(item.asOf, -89)).sort()[0]!;
  const maxEnd = eligible.map((item) => item.asOf).sort().at(-1)!;
  const minSnapshotDate = addDays(minStart, -2);
  const maxSnapshotDate = addDays(maxEnd, 2);
  const { data: snapshotData, error: snapshotError } = await (db as any).from("money_score_snapshots")
    .select("user_id,as_of").in("user_id", userIds)
    .gte("as_of", minSnapshotDate).lte("as_of", maxSnapshotDate);
  if (snapshotError) throw new Error("MONEY_DAILY_SNAPSHOT_READ_FAILED");
  const snapshotKeys = new Set((Array.isArray(snapshotData) ? snapshotData as Row[] : [])
    .map((row: Row) => asString(row.user_id) + ":" + asString(row.as_of).slice(0, 10)));
  const pendingEligible = eligible.filter((item) => !snapshotKeys.has(item.userId + ":" + item.asOf));
  let processed = 0, skipped = profiles.length - pendingEligible.length, failed = 0;
  if (pendingEligible.length === 0) return { processed, skipped, failed };

  const pendingUserIds = pendingEligible.map((item) => item.userId);
  const [
    transactions, categories, accountBalances, accountMetadata,
    goals, goalMetadata, subscriptions, checkins, contributions,
  ] = await Promise.all([
    readRows(db, "money_transactions", "user_id,id,amount,kind,occurred_on,category_id,updated_at,deleted_at", pendingUserIds, minStart, maxEnd),
    readRows(db, "money_categories", "user_id,id,name,kind,system_key,updated_at,deleted_at", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_account_balances", "user_id,account_id,name,type,balance", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_accounts", "user_id,id,created_at,updated_at,deleted_at", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_goal_progress", "user_id,goal_id,name,target_amount,target_date,saved_amount,progress", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_goals", "user_id,id,created_at,updated_at,deleted_at", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_subscriptions", "user_id,id,name,amount,cycle,next_due_on,last_used_on,status,created_at,updated_at,deleted_at", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_checkins", "user_id,answered_at,updated_at,deleted_at", pendingUserIds, undefined, undefined, 100_000),
    readRows(db, "money_goal_contributions", "user_id,occurred_on,updated_at,deleted_at", pendingUserIds, minStart, maxEnd, 100_000),
  ]);

  const txByUser = groupByUser(transactions);
  const catsByUser = groupByUser(categories);
  const balancesByUser = groupByUser(accountBalances);
  const accountsByUser = groupByUser(accountMetadata);
  const goalsByUser = groupByUser(goals);
  const goalMetaByUser = groupByUser(goalMetadata);
  const subsByUser = groupByUser(subscriptions);
  const checkinsByUser = groupByUser(checkins);
  const contributionsByUser = groupByUser(contributions);

  for (const item of pendingEligible) {
    try {
      const txRows = (txByUser.get(item.userId) ?? []).filter((row) => {
        const date = dateOnly(row.occurred_on);
        return date && date >= addDays(item.asOf, -89) && date <= item.asOf;
      });
      const categoryRows = catsByUser.get(item.userId) ?? [];
      const balanceRows = balancesByUser.get(item.userId) ?? [];
      const goalProgress = goalsByUser.get(item.userId) ?? [];
      const goalRows = goalMetaByUser.get(item.userId) ?? [];
      const goalCreatedAt = new Map(goalRows.map((row) => [asString(row.id), dateOnly(row.created_at) ?? item.asOf]));
      const subscriptionRows = (subsByUser.get(item.userId) ?? []).filter((row) => row.status === "active");
      const allActivityRows = [
        ...txRows, ...categoryRows, ...balanceRows, ...(accountsByUser.get(item.userId) ?? []),
        ...goalProgress, ...goalRows, ...subscriptionRows,
        ...(checkinsByUser.get(item.userId) ?? []), ...(contributionsByUser.get(item.userId) ?? []),
      ];
      const latestActivity = latestActivityOn(allActivityRows, ["occurred_on"], ["updated_at", "created_at", "answered_at"]);
      if (!latestActivity || moneyDateDaysBetween(latestActivity, item.asOf) > 21) { skipped++; continue; }

      const txCategory = new Map(categoryRows.map((row) => [asString(row.id), row]));
      const scoreInput = {
        asOf: item.asOf,
        transactions: txRows.map((row) => ({
          amount: row.amount, kind: row.kind, occurredOn: asString(row.occurred_on),
          categorySystemKey: asString(txCategory.get(asString(row.category_id))?.system_key) || null,
        })),
        accounts: balanceRows.map((row) => ({ type: asString(row.type), balance: row.balance })),
        monthlyBudget: item.profile.monthly_budget,
        goals: goalProgress.map((row) => ({
          targetAmount: row.target_amount, savedAmount: row.saved_amount,
          createdOn: goalCreatedAt.get(asString(row.goal_id)) ?? item.asOf,
          targetDate: dateOnly(row.target_date),
        })),
        subscriptions: subscriptionRows.map((row) => ({
          amount: row.amount, cycle: row.cycle, status: "active" as const,
          lastUsedOn: dateOnly(row.last_used_on),
          createdOn: dateOnly(row.created_at) ?? item.asOf,
        })),
        hasDebtCategory: categoryRows.some((row) => row.system_key === "debt"),
      };
      const score = calculateMoneyScore(scoreInput);
      const monthStart = item.asOf.slice(0, 8) + "01";
      const monthTx = txRows.filter((row) => asString(row.occurred_on) >= monthStart && asString(row.occurred_on) <= item.asOf);
      const spentMonthCents = monthTx.reduce((sum, row) =>
        row.kind === "expense" ? sum + Math.max(0, moneyToMinorUnits(String(row.amount))) : sum, 0);
      const spentMonth = (spentMonthCents / 100).toFixed(2);
      const lastTransactionOn = txRows.map((row) => dateOnly(row.occurred_on)).filter((v): v is string => Boolean(v))
        .sort().at(-1) ?? null;
      const cushion = score.components.find((component) => component.key === "cushion");
      const cushionMonths = cushion && typeof cushion.value.months === "number" ? cushion.value.months : null;
      const monthBudget = item.profile.monthly_budget;
      const budgetPreviousPace = expectedPreviousPace(monthTx, item.asOf, monthBudget);
      const insights = generateMoneyInsights({
        asOf: item.asOf,
        subscriptions: subscriptionRows.map((row) => ({
          id: asString(row.id), name: asString(row.name), amount: row.amount, cycle: row.cycle,
          nextDueOn: asString(row.next_due_on), lastUsedOn: dateOnly(row.last_used_on),
          createdOn: dateOnly(row.created_at) ?? item.asOf, status: "active" as const,
        })),
        monthlyBudget: monthBudget,
        spentMonthToDate: spentMonth,
        previousBudgetPace: budgetPreviousPace,
        goals: goalProgress.map((row) => ({
          id: asString(row.goal_id), name: asString(row.name),
          createdOn: goalCreatedAt.get(asString(row.goal_id)) ?? item.asOf,
          progress: Number(row.progress), targetAmount: row.target_amount, savedAmount: row.saved_amount,
          targetDate: dateOnly(row.target_date),
        })),
        categorySpikes: buildCategorySpikeInputs(txRows, categoryRows, item.asOf),
        cushionMonths,
        lastTransactionOn,
      });
      const insightRows = insights.map((insight) => ({
        user_id: item.userId, kind: insight.kind, severity: insight.severity,
        title: insight.title, body: insight.body, data: insight.data,
        impact_amount: insight.impact_amount, dedupe_key: insight.dedupe_key,
        generated_for: insight.generated_for, expires_at: insight.expires_at, status: "new",
      }));
      // Write insights first. If the snapshot write fails, a retry can safely
      // re-run because (user_id, dedupe_key) is unique and duplicates are ignored.
      if (insightRows.length) {
        const { error } = await (db as any).from("money_insights")
          .upsert(insightRows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true });
        if (error) throw new Error("MONEY_DAILY_INSIGHT_WRITE_FAILED");
      }
      // score is NOT NULL in the supplied schema. A low-confidence 0 is a storage
      // sentinel only; every read path must suppress it when confidence is low.
      const { error: snapshotError } = await (db as any).from("money_score_snapshots")
        .upsert({
          user_id: item.userId, as_of: item.asOf, score: score.score ?? 0,
          confidence: score.confidence, components: score.components, ruleset_version: score.ruleset_version,
        }, { onConflict: "user_id,as_of", ignoreDuplicates: true });
      if (snapshotError) throw new Error("MONEY_DAILY_SCORE_WRITE_FAILED");
      processed++;
    } catch {
      failed++;
    }
  }
  return { processed, skipped, failed };
}

export async function processDailyMoneyJob(args: {
  db: SupabaseClient;
  now?: Date;
  cursor?: string | null;
  batchSize?: number;
  timeBudgetMs?: number;
}): Promise<{
  ok: true; processed: number; skipped: number; failed: number;
  batches: number; hasMore: boolean; nextCursor: string | null;
  durationMs: number; timeBudgetExceeded: boolean;
}> {
  const now = args.now ?? new Date();
  const started = Date.now();
  const timeBudget = Math.min(MONEY_DAILY_MAX_BUDGET_MS, Math.max(1_000, args.timeBudgetMs ?? MONEY_DAILY_DEFAULT_BUDGET_MS));
  const batchSize = Math.min(MONEY_DAILY_BATCH_SIZE, Math.max(1, Math.floor(args.batchSize ?? MONEY_DAILY_BATCH_SIZE)));
  let cursor = args.cursor ?? null;
  let processed = 0, skipped = 0, failed = 0, batches = 0;
  let hasMore = false, timeBudgetExceeded = false;

  while (Date.now() - started < timeBudget) {
    let query: any = (args.db as any).from("money_profiles")
      .select("user_id,timezone,brief_local_hour,monthly_budget,currency_code,ai_data_access,ai_access_decided_at,ai_proactive_enabled,updated_at")
      .eq("ai_proactive_enabled", true).neq("ai_data_access", "off")
      .not("ai_access_decided_at", "is", null)
      .order("user_id", { ascending: true }).limit(batchSize);
    if (cursor) query = query.gt("user_id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("MONEY_DAILY_PROFILE_READ_FAILED");
    const profiles = Array.isArray(data) ? data.filter((row: unknown): row is Row => typeof row === "object" && row !== null && !Array.isArray(row)) : [];
    if (profiles.length === 0) { hasMore = false; cursor = null; break; }
    batches++;
    const pageResult = await readPage(args.db, profiles, now);
    processed += pageResult.processed;
    skipped += pageResult.skipped;
    failed += pageResult.failed;
    cursor = asString(profiles[profiles.length - 1]!.user_id) || cursor;
    if (profiles.length < batchSize) { hasMore = false; cursor = null; break; }
    hasMore = true;
    if (Date.now() - started >= timeBudget) {
      timeBudgetExceeded = true;
      break;
    }
  }
  return {
    ok: true, processed, skipped, failed, batches, hasMore,
    nextCursor: hasMore ? cursor : null,
    durationMs: Date.now() - started, timeBudgetExceeded,
  };
}

export function previewMoneyDailyBrief(insights: Parameters<typeof selectDailyMoneyBrief>[0]): ReturnType<typeof selectDailyMoneyBrief> {
  return selectDailyMoneyBrief(insights, 3);
}
