import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCategorySpikeInputs, processDailyMoneyJob, readMoneyLocalClock,
} from "../../src/server/money-manager-daily.js";

const asOf = "2026-12-17";
function dateAgo(days: number): string {
  return new Date(Date.parse(asOf + "T00:00:00Z") - days * 86_400_000).toISOString().slice(0, 10);
}

test("local clock uses the user's IANA timezone", () => {
  const clock = readMoneyLocalClock("Africa/Lagos", new Date("2026-12-17T06:00:00.000Z"));
  assert.deepEqual(clock, { date: "2026-12-17", hour: 7 });
  assert.equal(readMoneyLocalClock("not/a-zone", new Date("2026-12-17T06:00:00Z")).hour, 6);
});

test("category spike baseline uses the median of four weekly buckets, annualisable input stays precise", () => {
  const rows = [
    { category_id: "cat", kind: "expense", amount: "100.00", occurred_on: dateAgo(22) },
    { category_id: "cat", kind: "expense", amount: "200.00", occurred_on: dateAgo(15) },
    { category_id: "cat", kind: "expense", amount: "300.00", occurred_on: dateAgo(8) },
    { category_id: "cat", kind: "expense", amount: "400.00", occurred_on: dateAgo(1) },
    { category_id: "cat", kind: "expense", amount: "1500.00", occurred_on: asOf },
  ];
  const result = buildCategorySpikeInputs(rows, [{ id: "cat", name: "Food" }], asOf);
  assert.deepEqual(result, [{ categoryId: "cat", categoryName: "Food", currentMonthTotal: 2400, fourWeekMedian: 1000 }]);
});

class Query {
  private filters: Array<(row: Record<string, any>) => boolean> = [];
  private take = 1000;
  private offset = 0;
  private upsertData: any = null;
  constructor(private db: FakeDb, private table: string) {}
  select(_columns: string) { return this; }
  eq(key: string, value: unknown) { this.filters.push((row) => row[key] === value); return this; }
  neq(key: string, value: unknown) { this.filters.push((row) => row[key] !== value); return this; }
  not(key: string, operator: string, value: unknown) {
    this.filters.push((row) => operator === "is" && value === null ? row[key] !== null && row[key] !== undefined : true);
    return this;
  }
  gt(key: string, value: string) { this.filters.push((row) => String(row[key] ?? "") > value); return this; }
  gte(key: string, value: string) { this.filters.push((row) => String(row[key] ?? "") >= value); return this; }
  lte(key: string, value: string) { this.filters.push((row) => String(row[key] ?? "") <= value); return this; }
  in(key: string, values: unknown[]) { this.filters.push((row) => values.includes(row[key])); return this; }
  is(key: string, value: unknown) { this.filters.push((row) => value === null ? row[key] == null : row[key] === value); return this; }
  order(_key: string, _options: unknown) { return this; }
  limit(value: number) { this.take = value; return this; }
  range(start: number, end: number) { this.offset = start; this.take = end - start + 1; return this; }
  upsert(data: unknown, _options: unknown) { this.upsertData = data; return this; }
  then(resolve: (result: any) => unknown, reject?: (error: unknown) => unknown) {
    return this.run().then(resolve, reject);
  }
  private async run(): Promise<any> {
    const rows = this.db.tables.get(this.table) ?? [];
    if (this.upsertData !== null) {
      const inserts = Array.isArray(this.upsertData) ? this.upsertData : [this.upsertData];
      for (const row of inserts) {
        const duplicate = this.table === "money_score_snapshots"
          ? rows.some((old) => old.user_id === row.user_id && old.as_of === row.as_of)
          : this.table === "money_insights"
            ? rows.some((old) => old.user_id === row.user_id && old.dedupe_key === row.dedupe_key)
            : false;
        if (!duplicate) rows.push({ ...row });
      }
      this.db.tables.set(this.table, rows);
      return { data: rows, error: null };
    }
    const matched = rows.filter((row) => this.filters.every((filter) => filter(row))).slice(this.offset, this.offset + this.take);
    return { data: matched, error: null };
  }
}
class FakeDb {
  tables = new Map<string, Record<string, any>[]>();
  from(table: string) { return new Query(this, table); }
  seed(table: string, ...rows: Record<string, any>[]) { this.tables.set(table, rows); return this; }
}


test("category spike aggregation preserves cents without floating-point drift", () => {
  const rows = [
    { category_id: "cat", kind: "expense", amount: "0.10", occurred_on: dateAgo(22) },
    { category_id: "cat", kind: "expense", amount: "0.20", occurred_on: dateAgo(15) },
    { category_id: "cat", kind: "expense", amount: "0.30", occurred_on: dateAgo(8) },
    { category_id: "cat", kind: "expense", amount: "0.40", occurred_on: dateAgo(1) },
    { category_id: "cat", kind: "expense", amount: "0.10", occurred_on: asOf },
    { category_id: "cat", kind: "expense", amount: "0.20", occurred_on: asOf },
  ];
  const result = buildCategorySpikeInputs(rows, [{ id: "cat", name: "Food" }], asOf);
  assert.equal(result[0]?.currentMonthTotal, 1.2);
  assert.equal(result[0]?.fourWeekMedian, 1);
});

test("daily job respects the local two-hour lead, consent, and low-confidence storage sentinel", async () => {
  const db = new FakeDb().seed("money_profiles", {
    user_id: "00000000-0000-4000-8000-000000000001",
    timezone: "Africa/Lagos", brief_local_hour: 9, monthly_budget: null,
    ai_data_access: "full", ai_access_decided_at: "2026-12-01T08:00:00Z",
    ai_proactive_enabled: true, updated_at: "2026-12-17T06:00:00Z",
  });
  for (const table of [
    "money_score_snapshots", "money_insights", "money_transactions",
    "money_categories", "money_account_balances", "money_goal_progress",
    "money_goals", "money_subscriptions", "money_checkins", "money_goal_contributions",
  ]) db.seed(table);
  db.seed("money_checkins", {
    user_id: "00000000-0000-4000-8000-000000000001",
    answered_at: "2026-12-17T06:00:00.000Z", deleted_at: null,
  });
  const result = await processDailyMoneyJob({
    db: db as any, now: new Date("2026-12-17T06:00:00Z"), timeBudgetMs: 5000,
  });
  assert.equal(result.processed, 1);
  const snapshots = db.tables.get("money_score_snapshots") ?? [];
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0]!.confidence, "low");
  assert.equal(snapshots[0]!.score, 0);
  assert.equal(db.tables.get("money_transactions")?.length, 0);
  const retry = await processDailyMoneyJob({
    db: db as any, now: new Date("2026-12-17T06:01:00Z"), timeBudgetMs: 5000,
  });
  assert.equal(retry.processed, 0);
  assert.equal(retry.skipped, 1);
  assert.equal(db.tables.get("money_score_snapshots")?.length, 1);
});

test("daily job ignores profiles with AI access off", async () => {
  const db = new FakeDb().seed("money_profiles", {
    user_id: "00000000-0000-4000-8000-000000000001",
    timezone: "Africa/Lagos", brief_local_hour: 9, monthly_budget: 100,
    ai_data_access: "off", ai_access_decided_at: "2026-12-01T08:00:00Z",
    ai_proactive_enabled: true, updated_at: "2026-12-17T06:00:00Z",
  });
  const result = await processDailyMoneyJob({
    db: db as any, now: new Date("2026-12-17T06:00:00Z"), timeBudgetMs: 5000,
  });
  assert.equal(result.processed, 0);
  assert.equal(result.batches, 0);
});
