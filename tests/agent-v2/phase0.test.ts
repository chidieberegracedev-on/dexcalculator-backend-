import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildDeviceContextInput,
  canUseParallelAndroidTools,
  getPhase0OutputTokenLimit,
  inferPhase0Route,
  resolveAvailableToolIds,
} from "../../src/server/agent-v2.js";
import { validateAgentResponse } from "../../src/server/agent-response-validator.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";

test("router: greeting uses the chat output budget", () => {
  assert.equal(inferPhase0Route({ message: "Hello there" }), "chat");
  assert.equal(getPhase0OutputTokenLimit({ message: "Hello there" }), 1200);
});

test("router: the Phase 0 route budgets match the blueprint", () => {
  assert.equal(getPhase0OutputTokenLimit({ message: "Calculate compound interest" }), 1500);
  assert.equal(getPhase0OutputTokenLimit({ message: "Help me make a financial plan" }), 2500);
  assert.equal(getPhase0OutputTokenLimit({ message: "Schedule a reminder" }), 1500);
  assert.equal(getPhase0OutputTokenLimit({ hasAttachments: true }), 3000);
  assert.equal(getPhase0OutputTokenLimit({ message: "Make a chart" }), 2500);
  assert.equal(getPhase0OutputTokenLimit({ message: "Build a website" }), 12000);
  assert.equal(getPhase0OutputTokenLimit({ message: "Open settings" }), 800);
});

test("router: attachments take priority over text keywords", () => {
  assert.equal(inferPhase0Route({ message: "Build a website from this file", hasAttachments: true }), "document");
});

test("tool router: missing availableToolIds fails closed to read-only IDs", () => {
  const allowed = resolveAvailableToolIds({}, true);
  assert.ok(allowed.length > 0);
  assert.ok(allowed.length < 50);
  assert.ok(allowed.includes("calc.run"));
  assert.ok(!allowed.includes("calc.save"));
  assert.ok(!allowed.includes("plan.create"));
  assert.ok(!allowed.includes("plan.delete"));
});

test("tool router: parallel tool calls are restricted to read-only allowlists", () => {
  assert.equal(canUseParallelAndroidTools(["calc.run", "app.search"]), true);
  assert.equal(canUseParallelAndroidTools(["calc.run", "plan.create"]), false);
  assert.equal(canUseParallelAndroidTools([]), false);
});

test("tool router: an explicit empty tool list means no tools", () => {
  assert.deepEqual(resolveAvailableToolIds({ availableToolIds: [] }, true), []);
});

test("tool router: supplied IDs are intersected with the canonical catalogue", () => {
  assert.deepEqual(resolveAvailableToolIds({
    availableToolIds: ["calc.run", "plan.delete", "invented.tool", "calc.run"],
  }, true), ["calc.run", "plan.delete"]);
});

test("assembler: device context is a separate developer input", () => {
  const input = buildDeviceContextInput({
    timezone: "Africa/Lagos",
    currentRoute: "Home",
    availableCalculatorIds: ["compound_interest", "bad id"],
    secretLikeField: "must not be copied",
  }, ["calc.run"]);
  assert.equal(input.length, 1);
  assert.equal(input[0].role, "developer");
  const message = (input[0].content as Array<{text:string}>)[0].text;
  assert.match(message, /Africa\/Lagos/);
  assert.match(message, /calc.run/);
  assert.match(message, /compound_interest/);
  assert.doesNotMatch(message, /secretLikeField|must not be copied/);
});

test("validator: a well-formed v1 response remains valid", () => {
  const candidate = {
    version: "1.0",
    schemaVersion: "1.0",
    mode: "answer",
    title: null,
    summaryText: "Hello.",
    blocks: [{
      id: "paragraph-1",
      type: "paragraph",
      title: null,
      fallbackText: "Hello.",
      text: "Hello.",
      tone: "normal",
    }],
    continuationSuggestions: [],
    continuationChips: [],
    isPartial: false,
    partialReason: null,
  };
  assert.equal(validateAgentResponse(candidate).valid, true);
});

test("validator: rejects invalid or missing response fields", () => {
  const candidate = { version: "1.0", blocks: [] };
  const result = validateAgentResponse(candidate);
  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
});

test("validator: every existing block type remains present in the schema", () => {
  const variants = (AGENT_STRUCTURED_RESPONSE_SCHEMA as {
    properties: { blocks: { items: { anyOf: Array<{properties: {type: {enum: string[]}}}> } } }
  }).properties.blocks.items.anyOf;
  const blockTypes = variants.flatMap((variant) => variant.properties.type.enum);
  for (const type of [
    "heading", "paragraph", "list", "table", "code", "citation", "metrics",
    "chart", "diagram", "options", "draft", "checklist", "recipe", "map",
    "images", "sports", "election", "connector", "calculation_card",
    "plan_preview", "schedule_preview", "document_summary", "copy_card",
    "partial_result", "error_card", "website", "download", "bundle",
    "interactive_calculator", "website_preview", "file_artifact",
  ]) {
    assert.ok(blockTypes.includes(type), `missing existing block type: ${type}`);
  }
});

test("eval suite: all Phase 0 router cases have the expected route", () => {
  const evalPath = resolve(process.cwd(), "evals/phase0.json");
  const cases = JSON.parse(readFileSync(evalPath, "utf8")) as Array<{
    id: string; message?: string; hasAttachments?: boolean; expectedRoute: string;
  }>;
  assert.ok(cases.length >= 12);
  for (const item of cases) {
    assert.equal(inferPhase0Route({
      message: item.message,
      hasAttachments: item.hasAttachments,
    }), item.expectedRoute, item.id);
  }
});
