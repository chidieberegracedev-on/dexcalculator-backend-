import test from "node:test";
import assert from "node:assert/strict";
import { validUuid } from "../../src/server/agent-runtime.js";

test("response action endpoints require a UUID message identifier", () => {
  assert.equal(validUuid("f3a3ef80-0c01-4b35-860b-00d7807f0e6e"), true);
  assert.equal(validUuid("not-a-message-id"), false);
  assert.equal(validUuid(""), false);
  assert.equal(validUuid(null), false);
});

test("regeneration is addressed to a persisted assistant message, not a run or client id", () => {
  assert.equal(validUuid("f3a3ef80-0c01-4b35-860b-00d7807f0e6e"), true);
  assert.equal(validUuid("run-123"), false);
});
