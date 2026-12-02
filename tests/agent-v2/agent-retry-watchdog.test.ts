import test from "node:test";
import assert from "node:assert/strict";
import { getIncompleteRetryConfig } from "../../src/server/agent-routing.js";
import { getStaleAgentRunIds } from "../../src/server/agent-watchdog.js";

test("incomplete retries double output budget up to the cap and reduce medium reasoning", () => {
  assert.deepEqual(getIncompleteRetryConfig(3000, "medium"), { maxOutputTokens: 6000, reasoningEffort: "low" });
  assert.deepEqual(getIncompleteRetryConfig(6000, "low"), { maxOutputTokens: 12000, reasoningEffort: "low" });
  assert.deepEqual(getIncompleteRetryConfig(12000, "none"), { maxOutputTokens: 16000, reasoningEffort: "none" });
});

test("watchdog marks only planning/running runs with no activity for over two minutes", () => {
  const now = Date.parse("2026-11-30T14:00:00.000Z");
  const runs = [
    { id: "stale-planning", status: "planning", started_at: "2026-11-30T13:55:00.000Z", updated_at: "2026-11-30T13:55:00.000Z" },
    { id: "stale-running", status: "running", started_at: "2026-11-30T13:50:00.000Z", updated_at: "2026-11-30T13:50:00.000Z" },
    { id: "recent-event", status: "running", started_at: "2026-11-30T13:50:00.000Z", updated_at: "2026-11-30T13:50:00.000Z" },
    { id: "stale-event-even-if-row-updated", status: "running", started_at: "2026-11-30T13:50:00.000Z", updated_at: "2026-11-30T13:59:00.000Z" },
    { id: "awaiting-tool", status: "awaiting_tool", started_at: "2026-11-30T13:00:00.000Z", updated_at: "2026-11-30T13:00:00.000Z" },
  ];
  assert.deepEqual(getStaleAgentRunIds(runs, new Map([
    ["recent-event", "2026-11-30T13:59:00.000Z"],
    ["stale-event-even-if-row-updated", "2026-11-30T13:50:00.000Z"],
  ]), now, 120_000), ["stale-planning", "stale-running", "stale-event-even-if-row-updated"]);
});
