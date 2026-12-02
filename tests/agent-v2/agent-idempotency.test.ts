import test from "node:test";
import assert from "node:assert/strict";
import { resolveIdempotentSubmissionThreadId } from "../../src/server/agent-idempotency.js";

const originalThread = "11111111-1111-4111-8111-111111111111";
const otherThread = "22222222-2222-4222-8222-222222222222";

test("a new submission keeps the requested thread", () => {
  assert.equal(resolveIdempotentSubmissionThreadId(null, originalThread), originalThread);
});

test("a retry without a local thread id resolves to the original thread", () => {
  assert.equal(resolveIdempotentSubmissionThreadId(originalThread, null), originalThread);
});

test("a retry with the same thread id stays in the original thread", () => {
  assert.equal(resolveIdempotentSubmissionThreadId(originalThread, originalThread), originalThread);
});

test("a retry cannot silently move an idempotency key to another thread", () => {
  assert.throws(
    () => resolveIdempotentSubmissionThreadId(originalThread, otherThread),
    { message: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST" },
  );
});

test("a missing original and requested thread remains null for new thread creation", () => {
  assert.equal(resolveIdempotentSubmissionThreadId(null, null), null);
});
