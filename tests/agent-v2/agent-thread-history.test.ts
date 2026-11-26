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
