import test from "node:test";
import assert from "node:assert/strict";
import { getThreadMessages } from "../../src/server/agent-runtime.js";

type Row = {
  id: string;
  run_id: string;
  client_message_id: string | null;
  role: "user" | "assistant";
  content: Record<string, unknown>;
  created_at: string;
};

test("thread history is ordered by created_at, with id only as a tie-breaker", async () => {
  const rows: Row[] = [
    {
      id: "00000000-0000-4000-8000-000000000003",
      run_id: "run-2",
      client_message_id: null,
      role: "assistant",
      content: { text: "Answer two" },
      created_at: "2026-11-26T10:02:00.000Z",
    },
    {
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      run_id: "run-1",
      client_message_id: "message-1",
      role: "user",
      content: { text: "Question one" },
      created_at: "2026-11-26T10:01:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000001",
      run_id: "run-2",
      client_message_id: "message-2",
      role: "user",
      content: { text: "Question two" },
      created_at: "2026-11-26T10:02:00.000Z",
    },
  ];

  const orderCalls: Array<{ column: string; ascending: boolean }> = [];
  const query = {
    select() { return this; },
    eq() { return this; },
    order(column: string, options: { ascending: boolean }) {
      orderCalls.push({ column, ascending: options.ascending });
      return this;
    },
    async limit() {
      const sorted = [...rows].sort((left, right) => {
        for (const order of orderCalls) {
          const a = String(left[order.column as keyof Row] ?? "");
          const b = String(right[order.column as keyof Row] ?? "");
          const comparison = a.localeCompare(b);
          if (comparison !== 0) return order.ascending ? comparison : -comparison;
        }
        return 0;
      });
      return { data: sorted, error: null };
    },
  };
  const db = { from: () => query } as never;

  const messages = await getThreadMessages(db, "thread-1", "user-1");

  assert.deepEqual(orderCalls, [
    { column: "created_at", ascending: true },
    { column: "id", ascending: true },
  ]);
  assert.deepEqual(messages.map((item) => item.content), [
    "Question one",
    "Question two",
    "Answer two",
  ]);
  assert.deepEqual(messages.map((item) => item.role), ["user", "user", "assistant"]);
});

test("thread history page returns the newest messages chronologically and a stable older cursor", async () => {
  const rows: Row[] = [
    {
      id: "00000000-0000-4000-8000-000000000003",
      run_id: "run-3",
      client_message_id: null,
      role: "assistant",
      content: { text: "Answer three" },
      created_at: "2026-11-26T10:03:00.000Z",
    },
    {
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      run_id: "run-1",
      client_message_id: "message-1",
      role: "user",
      content: { text: "Question one" },
      created_at: "2026-11-26T10:01:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000001",
      run_id: "run-2",
      client_message_id: "message-2",
      role: "user",
      content: { text: "Question two" },
      created_at: "2026-11-26T10:02:00.000Z",
    },
  ];
  const orderCalls: Array<{ column: string; ascending: boolean }> = [];
  let cursorFilter: string | null = null;
  const query = {
    select() { return this; },
    eq() { return this; },
    or(filter: string) { cursorFilter = filter; return this; },
    order(column: string, options: { ascending: boolean }) {
      orderCalls.push({ column, ascending: options.ascending });
      return this;
    },
    async limit(take: number) {
      let eligible = [...rows];
      if (cursorFilter) {
        const match = cursorFilter.match(/created_at\.lt\.([^,]+),and\(created_at\.eq\.([^,]+),id\.lt\.([^)]+)\)/);
        assert.ok(match);
        eligible = eligible.filter((row) => row.created_at < match[1]!
          || (row.created_at === match[2] && row.id < match[3]!));
      }
      const sorted = eligible.sort((left, right) => {
        for (const order of orderCalls) {
          const a = String(left[order.column as keyof Row] ?? "");
          const b = String(right[order.column as keyof Row] ?? "");
          const comparison = a.localeCompare(b);
          if (comparison !== 0) return order.ascending ? comparison : -comparison;
        }
        return 0;
      });
      return { data: sorted.slice(0, take), error: null };
    },
  };
  const db = { from: () => query } as never;

  const { getThreadHistoryPage } = await import("../../src/server/agent-runtime.js");
  const page = await getThreadHistoryPage(db, "thread-1", "user-1", { limit: 2 });

  assert.deepEqual(orderCalls, [
    { column: "created_at", ascending: false },
    { column: "id", ascending: false },
  ]);
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.messages.map((item) => item.content), ["Question two", "Answer three"]);
  assert.deepEqual(page.nextCursor, {
    createdAt: "2026-11-26T10:02:00.000Z",
    id: "00000000-0000-4000-8000-000000000001",
  });

  orderCalls.length = 0;
  const olderPage = await getThreadHistoryPage(db, "thread-1", "user-1", {
    limit: 2,
    before: page.nextCursor,
  });
  assert.match(String(cursorFilter), /created_at\.lt\.2026-11-26T10:02:00\.000Z/);
  assert.match(String(cursorFilter), /id\.lt\.00000000-0000-4000-8000-000000000001/);
  assert.deepEqual(olderPage.messages.map((item) => item.content), ["Question one"]);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextCursor, null);
});
