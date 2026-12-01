import test from "node:test";
import assert from "node:assert/strict";
import { getAgentThreadListPage, getThreadMessages, generateAgentThreadTitle } from "../../src/server/agent-runtime.js";

type Row = {
  id: string;
  run_id: string;
  client_message_id: string | null;
  role: "user" | "assistant";
  content: Record<string, unknown>;
  created_at: string;
  seq: number;
};

test("thread history is ordered by server sequence, not timestamps or random UUIDs", async () => {
  const rows: Row[] = [
    {
      id: "00000000-0000-4000-8000-000000000003",
      run_id: "run-2",
      client_message_id: null,
      role: "assistant",
      content: { text: "Answer two" },
      created_at: "2026-11-26T10:02:00.000Z",
      seq: 3,
    },
    {
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      run_id: "run-1",
      client_message_id: "message-1",
      role: "user",
      content: { text: "Question one" },
      created_at: "2026-11-26T10:01:00.000Z",
      seq: 1,
    },
    {
      id: "00000000-0000-4000-8000-000000000001",
      run_id: "run-2",
      client_message_id: "message-2",
      role: "user",
      content: { text: "Question two" },
      created_at: "2026-11-26T10:02:00.000Z",
      seq: 2,
    },
  ];

  const orderCalls: Array<{ column: string; ascending: boolean }> = [];
  const query = {
    select() { return this; },
    eq() { return this; },
    in() { return { data: [], error: null }; },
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
    { column: "seq", ascending: true },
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
      seq: 3,
    },
    {
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      run_id: "run-1",
      client_message_id: "message-1",
      role: "user",
      content: { text: "Question one" },
      created_at: "2026-11-26T10:01:00.000Z",
      seq: 1,
    },
    {
      id: "00000000-0000-4000-8000-000000000001",
      run_id: "run-2",
      client_message_id: "message-2",
      role: "user",
      content: { text: "Question two" },
      created_at: "2026-11-26T10:02:00.000Z",
      seq: 2,
    },
  ];
  const orderCalls: Array<{ column: string; ascending: boolean }> = [];
  let cursorFilter: string | null = null;
  const query = {
    select() { return this; },
    eq() { return this; },
    in() { return { data: [], error: null }; },
    or(filter: string) { cursorFilter = filter; return this; },
    lt(column: string, value: number) { cursorFilter = `${column}.lt.${value}`; return this; },
    gt(column: string, value: number) { cursorFilter = `${column}.gt.${value}`; return this; },
    order(column: string, options: { ascending: boolean }) {
      orderCalls.push({ column, ascending: options.ascending });
      return this;
    },
    async limit(take: number) {
      let eligible = [...rows];
      if (cursorFilter?.startsWith("seq.lt.")) {
        const beforeSeq = Number(cursorFilter.slice("seq.lt.".length));
        eligible = eligible.filter((row) => row.seq < beforeSeq);
      } else if (cursorFilter?.startsWith("seq.gt.")) {
        const afterSeq = Number(cursorFilter.slice("seq.gt.".length));
        eligible = eligible.filter((row) => row.seq > afterSeq);
      } else if (cursorFilter) {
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
    { column: "seq", ascending: false },
    { column: "id", ascending: false },
  ]);
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.messages.map((item) => item.content), ["Question two", "Answer three"]);
  assert.deepEqual(page.nextCursor, {
    seq: 2,
    createdAt: "2026-11-26T10:02:00.000Z",
    id: "00000000-0000-4000-8000-000000000001",
  });

  orderCalls.length = 0;
  const olderPage = await getThreadHistoryPage(db, "thread-1", "user-1", {
    limit: 2,
    before: page.nextCursor,
  });
  assert.equal(cursorFilter, "seq.lt.2");
  assert.deepEqual(olderPage.messages.map((item) => item.content), ["Question one"]);
  assert.equal(olderPage.hasMore, false);
  assert.equal(olderPage.nextCursor, null);

  cursorFilter = null;
  orderCalls.length = 0;
  const firstForwardPage = await getThreadHistoryPage(db, "thread-1", "user-1", {
    limit: 2,
    afterSeq: 0,
  });
  assert.deepEqual(firstForwardPage.messages.map((item) => item.content), ["Question one", "Question two"]);
  assert.equal(firstForwardPage.hasMore, true);
  assert.equal(firstForwardPage.nextAfterSeq, 2);
  assert.equal(firstForwardPage.nextCursor, null);

  cursorFilter = null;
  orderCalls.length = 0;
  const secondForwardPage = await getThreadHistoryPage(db, "thread-1", "user-1", {
    limit: 2,
    afterSeq: firstForwardPage.nextAfterSeq!,
  });
  assert.deepEqual(secondForwardPage.messages.map((item) => item.content), ["Answer three"]);
  assert.equal(secondForwardPage.hasMore, false);
  assert.equal(secondForwardPage.nextAfterSeq, 3);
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
  assert.deepEqual(filters, [["user_id", "account-user"], ["incognito", false]]);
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
