import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AGENT_RUN_EVENT_TYPES } from "../../src/server/agent-run-events.js";

const migrationPath = resolve(
  process.cwd(),
  "supabase/migrations/20261125221000_agent_run_event_types_and_idempotency_guard.sql",
);
const migration = readFileSync(migrationPath, "utf8");
const eventMigration = readFileSync(resolve(
  process.cwd(),
  "supabase/migrations/20261130134329_agent_provider_incomplete_event.sql",
), "utf8");

test("persisted run-event constraint covers every canonical runtime event and legacy event", () => {
  const check = eventMigration.match(/check\s*\(\s*event_type\s+in\s*\(([\s\S]*?)\)\s*\)/i);
  assert.ok(check, "migration must define the event_type CHECK constraint");
  const sqlTypes = [...check[1]!.matchAll(/'((?:[^']|'')*)'/g)].map((match) => match[1]!);
  assert.deepEqual([...sqlTypes].sort(), [...AGENT_RUN_EVENT_TYPES].sort());
});

test("atomic idempotency rejects reuse across different messages, threads or attachments", () => {
  assert.match(migration, /existing_thread_id\s*<>\s*p_thread_id/);
  assert.match(migration, /existing_content->>'text'[\s\S]*<>\s*coalesce\(p_message/);
  assert.match(migration, /existing_content->'attachments'[\s\S]*<>\s*coalesce\(p_attachments/);
  assert.match(migration, /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST/);
});

test("start route delegates idempotency replay to atomic beginRun", () => {
  const startRoute = readFileSync(
    resolve(process.cwd(), "api/v1/agent/start.ts"),
    "utf8",
  );
  assert.doesNotMatch(startRoute, /findRunForClientMessage/);
  assert.match(startRoute, /if \(!begun\.created\)[\s\S]*respondWithExistingRun/);
  assert.match(startRoute, /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST/);
  assert.match(startRoute, /Generate a new UUID for every new message/);
});
