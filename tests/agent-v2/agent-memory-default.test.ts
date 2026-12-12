import test from "node:test";
import assert from "node:assert/strict";
import { isMemoryEnabledFor, memoryDefaultEnabled } from "../../src/server/agent-memory.js";

test("memory is on by default for users who never chose, and an explicit choice always wins", () => {
  assert.equal(memoryDefaultEnabled({}), true);
  assert.equal(isMemoryEnabledFor(null, {}), true);
  assert.equal(isMemoryEnabledFor({ enabled: false }, {}), false, "a user who turned it off stays off");
  assert.equal(isMemoryEnabledFor({ enabled: true }, { AGENT_MEMORY_DEFAULT_ENABLED: "false" }), true);
});

test("AGENT_MEMORY_DEFAULT_ENABLED=false restores the opt-in behaviour", () => {
  assert.equal(memoryDefaultEnabled({ AGENT_MEMORY_DEFAULT_ENABLED: "false" }), false);
  assert.equal(memoryDefaultEnabled({ AGENT_MEMORY_DEFAULT_ENABLED: " FALSE " }), false);
  assert.equal(isMemoryEnabledFor(null, { AGENT_MEMORY_DEFAULT_ENABLED: "false" }), false);
  assert.equal(memoryDefaultEnabled({ AGENT_MEMORY_DEFAULT_ENABLED: "true" }), true);
});
