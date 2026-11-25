import test from "node:test";
import assert from "node:assert/strict";
import {
  buildThreadContext,
  estimateContextTokens,
  normalizeThreadTitle,
  shouldRefreshThreadSummary,
  type StoredThreadMessage,
} from "../../src/server/agent-context.js";

function message(id: string, role: StoredThreadMessage["role"], text: string): StoredThreadMessage {
  return { id, role, content: { text }, created_at: new Date(0).toISOString() };
}

test("context: keeps only the last six turns verbatim", () => {
  const messages: StoredThreadMessage[] = [];
  for (let i = 1; i <= 9; i++) {
    messages.push(message(`u${i}`, "user", `question ${i}`));
    messages.push(message(`a${i}`, "assistant", `answer ${i}`));
  }
  const result = buildThreadContext({ messages });
  assert.equal(result.recentMessageIds.length, 12);
  assert.equal(result.recentMessageIds[0], "u4");
  assert.equal(result.recentMessageIds.at(-1), "a9");
});

test("context: summary is injected as data ahead of recent turns", () => {
  const result = buildThreadContext({
    messages: [message("u1", "user", "Current question")],
    summary: { goal: "Save for a house", decisions: ["Monthly target: 200000"] },
  });
  assert.equal(result.input[0].role, "developer");
  assert.match(JSON.stringify(result.input[0]), /Monthly target: 200000/);
  assert.equal(result.input[1].role, "user");
});

test("context: trims oldest turns before exceeding the configured context budget", () => {
  const messages: StoredThreadMessage[] = [];
  for (let i = 0; i < 8; i++) {
    messages.push(message(`u${i}`, "user", "x".repeat(500)));
    messages.push(message(`a${i}`, "assistant", "y".repeat(500)));
  }
  const result = buildThreadContext({ messages, maxRecentTokens: 900, maxContextTokens: 900 });
  assert.ok(result.estimatedTokens <= 900);
  assert.ok(result.recentMessageIds.length < 12);
});

test("summary: triggers at 3000 tokens, every eight turns or after a day", () => {
  assert.equal(shouldRefreshThreadSummary({ turnCount: 2, unSummarizedTokens: 3000 }), true);
  assert.equal(shouldRefreshThreadSummary({ turnCount: 8, unSummarizedTokens: 50 }), true);
  assert.equal(shouldRefreshThreadSummary({ turnCount: 1, unSummarizedTokens: 50, hoursSinceLastMessage: 24 }), true);
  assert.equal(shouldRefreshThreadSummary({ turnCount: 3, unSummarizedTokens: 50 }), false);
});

test("titles: accepts concise safe titles and rejects blank or oversized titles", () => {
  assert.equal(normalizeThreadTitle("  Monthly budget plan  "), "Monthly budget plan");
  assert.equal(normalizeThreadTitle("  "), null);
  assert.equal(normalizeThreadTitle("x".repeat(73)), null);
});

test("token estimator: provides a positive conservative estimate", () => {
  assert.ok(estimateContextTokens("DexCalc planning context") > 0);
});

test("context: 50-turn conversation retains early decisions in summary and only recent turns verbatim", () => {
  const messages: StoredThreadMessage[] = [];
  for (let i = 1; i <= 50; i++) {
    messages.push(message(`u${i}`, "user", i === 1
      ? "My original goal is to save ₦5,000,000 by December 2027. Keep this exact target."
      : `Turn ${i}: discuss the next step in the plan.`));
    messages.push(message(`a${i}`, "assistant", `Response ${i}: the next action is recorded.`));
  }
  const result = buildThreadContext({
    messages: messages.slice(-12),
    summary: {
      goal: "Save ₦5,000,000 by December 2027",
      decisions: ["Keep the exact ₦5,000,000 target"],
      facts: [{ fact: "Target date is December 2027", message_id: "u1" }],
      artifacts: ["plan_abc123"],
      state: "Continue the monthly savings plan",
    },
  });
  const serialized = JSON.stringify(result.input);
  assert.match(serialized, /₦5,000,000/);
  assert.match(serialized, /plan_abc123/);
  assert.equal(result.recentMessageIds.length, 12);
  assert.equal(result.recentMessageIds[0], "u45");
  assert.equal(result.recentMessageIds.at(-1), "a50");
});
