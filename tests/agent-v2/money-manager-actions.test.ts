import test from "node:test";
import assert from "node:assert/strict";
import { resolveMoneyManagerAction } from "../../src/server/money-manager-actions.js";

type Row = Record<string, any>;
class FakeQuery {
  private filters: Array<(row: Row) => boolean> = [];
  private updateData: Row | null = null;
  constructor(private db: FakeDb) {}
  select(_columns: string) { return this; }
  eq(key: string, value: unknown) { this.filters.push((row) => row[key] === value); return this; }
  maybeSingle() { return this.run(true); }
  update(value: Row) { this.updateData = value; return this; }
  then(resolve: (value: any) => unknown, reject?: (error: unknown) => unknown) {
    return this.run(false).then(resolve, reject);
  }
  private async run(single: boolean): Promise<any> {
    const found = this.db.rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.updateData) {
      for (const row of found) Object.assign(row, this.updateData);
      return { data: single ? (found[0] ?? null) : found, error: null };
    }
    return { data: single ? (found[0] ?? null) : found, error: null };
  }
}
class FakeDb {
  constructor(public rows: Row[]) {}
  from(_table: string) { return new FakeQuery(this); }
}

const now = new Date("2026-12-17T07:00:00.000Z");
const pending = (overrides: Row = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "user-a", status: "pending",
  expires_at: "2026-12-24T07:00:00.000Z",
  decided_at: null, applied_at: null, result: null,
  ...overrides,
});

test("approved phone action records applied status and app result", async () => {
  const action = pending();
  const userDb = new FakeDb([{ ...action }]);
  const adminDb = new FakeDb([{ ...action }]);
  const result = await resolveMoneyManagerAction({
    userDb: userDb as any, adminDb: adminDb as any,
    userId: "user-a", actionId: action.id, resolution: "applied",
    result: { repository: "money-goals", entityId: "goal-1", success: true }, now,
  });
  assert.equal(result.ok, true);
  assert.equal(adminDb.rows[0]!.status, "applied");
  assert.equal(adminDb.rows[0]!.applied_at, now.toISOString());
  assert.deepEqual(adminDb.rows[0]!.result, { repository: "money-goals", entityId: "goal-1", success: true });
});

test("rejected proposal is marked rejected and never applied", async () => {
  const action = pending();
  const userDb = new FakeDb([{ ...action }]);
  const adminDb = new FakeDb([{ ...action }]);
  const result = await resolveMoneyManagerAction({
    userDb: userDb as any, adminDb: adminDb as any,
    userId: "user-a", actionId: action.id, resolution: "rejected", now,
  });
  assert.equal(result.ok, true);
  assert.equal(adminDb.rows[0]!.status, "rejected");
  assert.equal(adminDb.rows[0]!.applied_at, null);
});

test("another user cannot resolve an action they do not own", async () => {
  const action = pending();
  const userDb = new FakeDb([{ ...action }]);
  const adminDb = new FakeDb([{ ...action }]);
  const result = await resolveMoneyManagerAction({
    userDb: userDb as any, adminDb: adminDb as any,
    userId: "user-b", actionId: action.id, resolution: "applied",
    result: { success: true }, now,
  });
  assert.deepEqual(result, {
    ok: false, status: 404, code: "MONEY_ACTION_NOT_FOUND",
    message: "The pending action was not found.",
  });
  assert.equal(adminDb.rows[0]!.status, "pending");
});

test("expired pending proposals are expired and cannot be applied", async () => {
  const action = pending({ expires_at: "2026-12-16T07:00:00.000Z" });
  const userDb = new FakeDb([{ ...action }]);
  const adminDb = new FakeDb([{ ...action }]);
  const result = await resolveMoneyManagerAction({
    userDb: userDb as any, adminDb: adminDb as any,
    userId: "user-a", actionId: action.id, resolution: "applied",
    result: { success: true }, now,
  });
  assert.equal(result.ok, false);
  assert.equal(adminDb.rows[0]!.status, "expired");
  assert.equal(adminDb.rows[0]!.applied_at, null);
});

test("already resolved proposals cannot be resolved a second time", async () => {
  const action = pending({ status: "rejected" });
  const userDb = new FakeDb([{ ...action }]);
  const adminDb = new FakeDb([{ ...action }]);
  const result = await resolveMoneyManagerAction({
    userDb: userDb as any, adminDb: adminDb as any,
    userId: "user-a", actionId: action.id, resolution: "applied",
    result: { success: true }, now,
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "MONEY_ACTION_NOT_PENDING");
  assert.equal(adminDb.rows[0]!.status, "rejected");
});
