import test from "node:test";
import assert from "node:assert/strict";
import { getAgentThreadListPage, getThreadMessages, getThreadMessagesAfterSeq, generateAgentThreadTitle } from "../../src/server/agent-runtime.js";

type Row = {
  id: string;
  run_id: string;
  client_message_id: string | null;
  role: "user" | "assistant";
  content: Record<string, unknown>;
  created_at: string;
  seq?: number;
  status?: string;
};

// A user message and its assistant placeholder are created in one transaction, so they share a
// created_at. Only the server-assigned seq can order them.
const TIED_ROWS = (): Row[] => [
  { id: "00000000-0000-4000-8000-000000000001", run_id: "run-1", client_message_id: null, role: "assistant",
    content: { text: "Answer one" }, created_at: "2026-11-26T10:01:00.000Z", seq: 2, status: "completed" },
  { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", run_id: "run-1", client_message_id: "message-1", role: "user",
    content: { text: "Question one" }, created_at: "2026-11-26T10:01:00.000Z", seq: 1, status: "completed" },
  { id: "00000000-0000-4000-8000-000000000003", run_id: "run-2", client_message_id: null, role: "assistant",
    content: { text: "Answer two" }, created_at: "2026-11-26T10:02:00.000Z", seq: 4, status: "completed" },
  { id: "11111111-1111-4111-8111-111111111111", run_id: "run-2", client_message_id: "message-2", role: "user",
    content: { text: "Question two" }, created_at: "2026-11-26T10:02:00.000Z", seq: 3, status: "completed" },
  { id: "22222222-2222-4222-8222-222222222222", run_id: "run-3", client_message_id: null, role: "assistant",
    content: { text: "" }, created_at: "2026-11-26T10:03:00.000Z", seq: 6, status: "running" },
];

function messageQuery(rows: Row[]) {
  const orderCalls: Array<{ column: string; ascending: boolean }> = [];
  const filters: Array<[string, unknown]> = [];
  let ltSeq: number | null = null;
  let gtSeq: number | null = null;
  let roleFilter: string[] | null = null;
  const query = {
    select() { return this; },
    eq(column: string, value: unknown) { filters.push([column, value]); return this; },
    in(column: string, values: string[]) { if (column === "role") { roleFilter = values; return this; } return { data: [], error: null }; },
    lt(column: string, value: number) { assert.equal(column, "seq"); ltSeq = value; return this; },
    gt(column: string, value: number) { assert.equal(column, "seq"); gtSeq = value; return this; },
    order(column: string, options: { ascending: boolean }) { orderCalls.push({ column, ascending: options.ascending }); return this; },
    async maybeSingle() {
      const id = filters.filter(([column]) => column === "id").at(-1)?.[1];
      const row = rows.find((item) => item.id === id);
      return { data: row ? { seq: row.seq } : null, error: null };
    },
    async limit(take: number) {
      let eligible = [...rows];
      if (ltSeq !== null) eligible = eligible.filter((row) => (row.seq as number) < ltSeq!);
      if (gtSeq !== null) eligible = eligible.filter((row) => (row.seq as number) > gtSeq!);
      if (roleFilter) eligible = eligible.filter((row) => roleFilter!.includes(row.role));
      eligible.sort((left, right) => {
        for (const order of orderCalls) {
          const a = Number(left[order.column as keyof Row] ?? 0);
          const b = Number(right[order.column as keyof Row] ?? 0);
          if (a !== b) return order.ascending ? a - b : b - a;
        }
        return 0;
      });
      return { data: eligible.slice(0, take), error: null };
    },
  };
  return { query, orderCalls, resetFilters: () => { filters.length = 0; ltSeq = null; gtSeq = null; roleFilter = null; } };
}

test("thread history is ordered by seq so a user message never trails its own reply", async () => {
  const { query, orderCalls } = messageQuery(TIED_ROWS());
  const db = { from: () => query } as never;

  const messages = await getThreadMessages(db, "thread-1", "user-1");

  assert.deepEqual(orderCalls, [{ column: "seq", ascending: true }]);
  assert.deepEqual(messages.map((item) => item.content), [
    "Question one", "Answer one", "Question two", "Answer two",
  ]);
  assert.deepEqual(messages.map((item) => item.role), ["user", "assistant", "user", "assistant"]);
  assert.deepEqual(messages.map((item) => item.seq), [1, 2, 3, 4]);
});

test("thread history page returns the newest messages in seq order with a seq based older cursor", async () => {
  const rows = TIED_ROWS();
  const { query, orderCalls, resetFilters } = messageQuery(rows);
  const db = { from: () => query } as never;

  const { getThreadHistoryPage } = await import("../../src/server/agent-runtime.js");
  const page = await getThreadHistoryPage(db, "thread-1", "user-1", { limit: 2 });

  assert.deepEqual(orderCalls, [{ column: "seq", ascending: false }]);
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.messages.map((item) => item.content), ["Question two", "Answer two"]);
  assert.deepEqual(page.nextCursor, {
    createdAt: "2026-11-26T10:02:00.000Z",
    id: "11111111-1111-4111-8111-111111111111",
  });

  orderCalls.length = 0;
  resetFilters();
  const olderPage = await getThreadHistoryPage(db, "thread-1", "user-1", { limit: 2, before: page.nextCursor });
  assert.deepEqual(olderPage.messages.map((item) => item.content), ["Question one", "Answer one"]);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextCursor, null);
});

test("incremental history uses afterSeq and returns a stable sequence continuation", async () => {
  const { query, orderCalls, resetFilters } = messageQuery(TIED_ROWS());
  const db = { from: () => query } as never;

  const first = await getThreadMessagesAfterSeq(db, "thread-1", "user-1", 1, 1);
  assert.deepEqual(orderCalls, [{ column: "seq", ascending: true }]);
  assert.deepEqual(first.messages.map((item) => item.seq), [2]);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextAfterSeq, 2);

  orderCalls.length = 0;
  resetFilters();
  const next = await getThreadMessagesAfterSeq(db, "thread-1", "user-1", first.nextAfterSeq!, 5);
  assert.deepEqual(next.messages.map((item) => item.seq), [3, 4]);
  assert.equal(next.hasMore, false);
  assert.equal(next.nextAfterSeq, null);
});

test("thread titles are derived from the first message and normalized safely", () => {
  assert.equal(generateAgentThreadTitle("  Build   me a portfolio website  "), "Build me a portfolio website");
  assert.equal(generateAgentThreadTitle(""), "New conversation");
  const title = generateAgentThreadTitle("Create a three-page PDF guide about saving money for my dream house and a long-term budget");
  assert.ok(title.length <= 64);
  assert.ok(!title.endsWith(" "));
});

test("account thread list is owner-scoped, excludes incognito threads and paginates newest activity first", async () => {
  const rows = [
    { id: "00000000-0000-4000-8000-000000000003", title: "Third", created_at: "2026-11-26T09:00:00.000Z", updated_at: "2026-11-26T10:03:00.000Z" },
    { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", title: "First", created_at: "2026-11-26T08:00:00.000Z", updated_at: "2026-11-26T10:01:00.000Z" },
    { id: "00000000-0000-4000-8000-000000000001", title: "Second", created_at: "2026-11-26T08:30:00.000Z", updated_at: "2026-11-26T10:02:00.000Z" },
  ];
  const filters: Array<[string, unknown]> = [];
  const orders: Array<{ column: string; ascending: boolean }> = [];
  let cursorFilter: string | null = null;
  const db = {
    from() {
      return {
        select() { return this; },
        eq(column: string, value: unknown) { filters.push([column, value]); return this; },
        is(column: string, value: unknown) { filters.push([column, value]); return this; },
        or(filter: string) { cursorFilter = filter; return this; },
        order(column: string, options: { ascending: boolean }) {
          orders.push({ column, ascending: options.ascending });
          return this;
        },
        async limit(take: number) {
          let eligible = [...rows];
          if (cursorFilter) {
            const match = cursorFilter.match(/updated_at\.lt\.([^,]+),and\(updated_at\.eq\.([^,]+),id\.lt\.([^)]+)\)/);
            assert.ok(match);
            eligible = eligible.filter((row) => row.updated_at < match[1]!
              || (row.updated_at === match[2] && row.id < match[3]!));
          }
          eligible.sort((left, right) => {
            for (const order of orders) {
              const a = String(left[order.column as keyof typeof left] ?? "");
              const b = String(right[order.column as keyof typeof right] ?? "");
              const comparison = a.localeCompare(b);
              if (comparison !== 0) return order.ascending ? comparison : -comparison;
            }
            return 0;
          });
          return { data: eligible.slice(0, take), error: null };
        },
      };
    },
  } as never;

  const first = await getAgentThreadListPage(db, "account-user", { limit: 2 });
  assert.deepEqual(filters, [["user_id", "account-user"], ["incognito", false], ["deleted_at", null]]);
  assert.deepEqual(orders, [
    { column: "updated_at", ascending: false },
    { column: "id", ascending: false },
  ]);
  assert.deepEqual(first.threads.map((thread) => thread.title), ["Third", "Second"]);
  assert.equal(first.hasMore, true);
  assert.deepEqual(first.nextCursor, {
    updatedAt: "2026-11-26T10:02:00.000Z",
    id: "00000000-0000-4000-8000-000000000001",
  });

  orders.length = 0;
  const older = await getAgentThreadListPage(db, "account-user", {
    limit: 2,
    before: first.nextCursor,
  });
  assert.match(String(cursorFilter), /updated_at\.lt\.2026-11-26T10:02:00\.000Z/);
  assert.deepEqual(older.threads.map((thread) => thread.title), ["First"]);
  assert.equal(older.hasMore, false);
  assert.equal(older.nextCursor, null);
});
