import test from "node:test";
import assert from "node:assert/strict";
import {
  isHistoryUuid,
  normalizeHistoryThreadIds,
  normalizeHistoryTitle,
  normalizeProjectName,
} from "../../src/server/agent-history.js";

const idA = "00000000-0000-4000-8000-000000000001";
const idB = "00000000-0000-4000-8000-000000000002";

test("history UUID validation rejects non-UUID identifiers", () => {
  assert.equal(isHistoryUuid(idA), true);
  assert.equal(isHistoryUuid("thread-1"), false);
  assert.equal(isHistoryUuid(null), false);
});

test("thread IDs are deduplicated and bounded for bulk actions", () => {
  assert.deepEqual(normalizeHistoryThreadIds([idA, idA, idB]), [idA, idB]);
  assert.throws(() => normalizeHistoryThreadIds([]), /THREAD_IDS_INVALID/);
  assert.throws(() => normalizeHistoryThreadIds(["thread-1"]), /THREAD_IDS_INVALID/);
  assert.throws(() => normalizeHistoryThreadIds(Array.from({ length: 101 }, () => idA)), /THREAD_IDS_INVALID/);
});

test("thread titles match the Android dialog length and trimming rules", () => {
  assert.equal(normalizeHistoryTitle("  Salary   planning  "), "Salary planning");
  assert.throws(() => normalizeHistoryTitle(" "), /THREAD_TITLE_INVALID/);
  assert.throws(() => normalizeHistoryTitle("x".repeat(61)), /THREAD_TITLE_INVALID/);
});

test("project names are normalized and limited to 40 characters", () => {
  assert.equal(normalizeProjectName("  Shop   finances "), "Shop finances");
  assert.throws(() => normalizeProjectName(" "), /PROJECT_NAME_INVALID/);
  assert.throws(() => normalizeProjectName("x".repeat(41)), /PROJECT_NAME_INVALID/);
});
