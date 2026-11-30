import test from "node:test";
import assert from "node:assert/strict";
import {
  getAgentThreadListPage,
  getThreadMessages,
  getThreadMessagesAfterSeq,
  generateAgentThreadTitle,
} from "../../src/server/agent-runtime.js";

type MessageRow = {
  id: string;
  seq: number;
  run_id: string;
  client_message_id: string | null;
  role: "user" | "assistant";
  status: "running" | "completed" | "failed";
  content: Record<string, unknown>;
  created_at: string;
  is_hidden?: boolean;
};

const rows: MessageRow[] = [
  {
    id: "00000000-0000-4000-8000-000000000003",
    seq: 3,
    run_id: "run-2",
    client_message_id: null,
    role: "assistant",
    status: "completed",
    content: { text: "Answer two" },
    // Deliberately earlier than seq 1 to prove that the server seq wins.
    created_at: "2026-11-26T09:59:00.000Z",
  },
  {
    id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    seq: 1,
    run_id: "run-1",
    client_message_id: "11111111-1111-4111-8111-111111111111",
    role: "user",
    status: "completed",
    content: { text: "Question one" },
    created_at: "2026-11-26T10:01:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000001",
    seq: 2,
    run_id: "run-2",
    client_message_id: "22222222-2222-4222-8222-222222222222",
    role: "user",
    status: "completed",
    content: { text: "Question two" },
    created_at: "2026-11-26T10:02:00.000Z",
  },
];

function createMessageDb(sourceRows: MessageRow[]) {
  return {
    from(table: string) {
      if (table === "agent_message_feedback") {
        const feedbackQuery = {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
            return Promise.resolve({ data: [], error: null }).then(resolve, reject);
          },
        };
        return feedbackQuery;
      }
      let ordering: Array<{ column: string; ascending: boolean }> = [];
      let afterSeq = 0;
      let limit = 100;
      let roleFilter: string[] | null = null;
      const query = {
        select() { return this; },
        eq() { return this; },
        is() { return this; },
        in(_column: string, values: string[]) { roleFilter = values; return this; },
        gt(column: string, value: number) {
          if (column === "seq") afterSeq = value;
          return this;
        },
        order(column: string, options: { ascending: boolean }) {
          ordering.push({ column, ascending: options.ascending });
          return this;
        },
        async limit(take: number) {
          limit = take;
          let eligible = sourceRows.filter((row) => !roleFilter || roleFilter.includes(row.role))
            .filter((row) => !row.is_hidden)
            .filter((row) => row.seq > afterSeq);
          eligible.sort((left, right) => {
            for (const order of ordering) {
              const a = String(left[order.column as keyof MessageRow] ?? "");
              const b = String(right[order.column as keyof MessageRow] ?? "");
              const comparison = a.localeCompare(b);
              if (comparison !== 0) return order.ascending ? comparison : -comparison;
            }
            return 0;
          });
          return { data: eligible.slice(0, take), error: null };
        },
      };
      return query;
    },
  };
}

test("full thread messages are ordered by server seq, never client or server timestamps", async () => {
  const db = createMessageDb(rows) as never;
  const messages = await getThreadMessages(db, "thread-1", "user-1");
  assert.deepEqual(messages.map((item) => item.seq), [1, 2, 3]);
  assert.deepEqual(messages.map((item) => item.content), ["Question one", "Question two", "Answer two"]);
  assert.deepEqual(messages.map((item) => item.role), ["user", "user", "assistant"]);
});

test("incremental history uses afterSeq and returns a stable sequence continuation", async () => {
  const db = createMessageDb(rows) as never;
  const page = await getThreadMessagesAfterSeq(db, "thread-1", "user-1", 1, 1);
  assert.deepEqual(page.messages.map((item) => item.seq), [2]);
  assert.equal(page.hasMore, true);
  assert.equal(page.nextAfterSeq, 2);

  const next = await getThreadMessagesAfterSeq(db, "thread-1", "user-1", page.nextAfterSeq!, 2);
  assert.deepEqual(next.messages.map((item) => item.seq), [3]);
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

test("account thread list excludes incognito/deleted threads and paginates latest activity first", async () => {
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
          orders.push({ column, ascending: options.ascending }); return this;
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
  assert.equal(first.threads[0]?.lastMessageAt, "2026-11-26T10:03:00.000Z");
  assert.equal(first.hasMore, true);
  assert.deepEqual(first.nextCursor, {
    updatedAt: "2026-11-26T10:02:00.000Z",
    id: "00000000-0000-4000-8000-000000000001",
  });

  orders.length = 0;
  const older = await getAgentThreadListPage(db, "account-user", { limit: 2, before: first.nextCursor });
  assert.match(String(cursorFilter), /updated_at\.lt\.2026-11-26T10:02:00\.000Z/);
  assert.deepEqual(older.threads.map((thread) => thread.title), ["First"]);
});
