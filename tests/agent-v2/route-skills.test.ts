import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createAgentRoutePlan } from "../../src/server/agent-routing.js";
import {
  autoActivateRouteSkills, searchAgentSkills, selectRouteSkills,
} from "../../src/server/agent-skill-manager.js";
import { AGENT_SKILL_PACKAGES } from "../../src/server/agent-skills.generated.js";
import { buildAgentV2Instructions } from "../../src/server/agent-prompts.js";
import { isEmptyBlock, repairResponseBlocks } from "../../src/server/agent-response-repair.js";
import { validateAgentResponse } from "../../src/server/agent-response-validator.js";
import { executeAgentSkillToolCall } from "../../src/server/agent-skill-tools.js";

const CALC_TOOLS = ["calc.list", "calc.get_schema", "calc.run"];

function plan(route: Parameters<typeof createAgentRoutePlan>[0]["route"], message: string, tools: string[] = [], context: string[] = []) {
  const base = createAgentRoutePlan({ route, message, availableToolIds: tools, availableContextIds: context });
  return autoActivateRouteSkills(base, { message, availableToolIds: tools, availableContextIds: context });
}

test("visual route unlocks diagram and chart without the model searching", () => {
  const result = plan("visual", "draw a flowchart of how a loan application works");
  assert.ok(result.skillIds.includes("visual-output"));
  assert.ok(result.allowedBlockTypes.includes("diagram"));
  assert.ok(result.allowedBlockTypes.includes("chart"));
  assert.ok(result.allowedBlockTypes.includes("table"), "visual route keeps its table capability");
});

test("chat unlocks drafts only when the message asks for one", () => {
  const email = plan("chat", "write an email asking a client to pay my invoice");
  assert.ok(email.skillIds.includes("native-content"));
  assert.ok(email.allowedBlockTypes.includes("draft"));
  const recipe = plan("chat", "give me a recipe for jollof rice");
  assert.ok(recipe.allowedBlockTypes.includes("recipe"));
  const greeting = plan("chat", "hi");
  assert.deepEqual(greeting.skillIds, []);
  const comparison = plan("chat", "compare three savings accounts for me");
  assert.deepEqual(comparison.skillIds, []);
});

test("calc route unlocks the calculator skill only when the device supports it", () => {
  const ready = plan("calc", "what is 6 dollars in naira", CALC_TOOLS, ["availableCalculatorIds"]);
  assert.ok(ready.skillIds.includes("calculator-workflows"));
  assert.ok(ready.allowedBlockTypes.includes("calculation_card"));
  assert.ok(!ready.allowedBlockTypes.includes("table"), "calculator route must not expose table blocks");
  const notReady = plan("calc", "what is 6 dollars in naira", [], []);
  assert.deepEqual(notReady.skillIds, []);
});

test("calculator-route skill loads do not advertise table blocks", () => {
  const result = executeAgentSkillToolCall({
    call: {
      callId: "load-visual-output",
      name: "agent_skill_load",
      arguments: { skill_id: "visual-output" },
    },
    availableToolIds: CALC_TOOLS,
    availableContextIds: ["availableCalculatorIds"],
    currentRoute: "calc",
  });
  const skill = result.skill as { allowedBlocks?: string[] } | undefined;
  assert.ok(skill);
  assert.ok(!skill.allowedBlocks?.includes("table"));
});

test("other specialist routes load their own skill", () => {
  assert.ok(plan("document", "summarize this", [], ["attachmentManifest"]).skillIds.includes("document-analysis"));
  assert.ok(plan("plan", "make a savings plan", ["plan.list", "plan.get_detail"], ["defaultCurrency"]).skillIds.includes("financial-planning"));
  assert.ok(plan("schedule", "remind me to pay rent", ["calendar.list_upcoming", "calendar.search"], ["timezone"]).skillIds.includes("plans-and-scheduling"));
});

test("build route is left to the dedicated artifact pipeline", () => {
  assert.deepEqual(selectRouteSkills({ route: "build", message: "make a website", availableToolIds: [], availableContextIds: [] }), []);
});

test("auto activation never loads more than two skills", () => {
  const result = plan("visual", "draw a diagram and a map and an email draft");
  assert.ok(result.skillIds.length <= 2);
});

test("skill search understands everyday words", () => {
  assert.equal(searchAgentSkills("flowchart of a process")[0]?.id, "visual-output");
  assert.equal(searchAgentSkills("mortgage")[0]?.id, "calculator-workflows");
  assert.equal(searchAgentSkills("email to a client")[0]?.id, "native-content");
  assert.equal(searchAgentSkills("reminder")[0]?.id, "plans-and-scheduling");
  assert.equal(searchAgentSkills("excel file")[0]?.id, "artifact-builder");
});

test("skill registry matches the skills folder", () => {
  const folders = fs.readdirSync(path.resolve("skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  assert.deepEqual(AGENT_SKILL_PACKAGES.map((skill) => skill.id).sort(), folders,
    "agent-skills.generated.ts is stale: run npm run generate:agent-skills and commit it");
});

test("every example block in a skill is valid against the strict schema", () => {
  let checked = 0;
  for (const skill of AGENT_SKILL_PACKAGES) {
    for (const match of skill.instructions.matchAll(/^EXAMPLE ([a-z_]+): (\{.*\})$/gm)) {
      const block = JSON.parse(match[2]);
      assert.equal(block.type, match[1], `${skill.id}: example label must equal block type`);
      assert.ok(skill.allowedBlocks.includes(block.type), `${skill.id}: example ${block.type} is not an allowed block`);
      const envelope = {
        version: "1.0", schemaVersion: "1.0", mode: "answer", title: null, summaryText: "x", blocks: [block],
        continuationSuggestions: [], continuationChips: [], isPartial: false, partialReason: null,
      };
      const result = validateAgentResponse(envelope);
      assert.ok(result.valid, `${skill.id} ${match[1]}: ${result.errors.join("; ")}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 8, "expected at least 8 example blocks across skills");
});

test("empty blocks are removed before reaching Android", () => {
  const empty = { id: "t", type: "table", title: null, headers: [], rows: [], caption: null, fallbackText: null };
  assert.equal(isEmptyBlock(empty), true);
  const repaired = repairResponseBlocks({
    summaryText: "Done.",
    blocks: [
      { id: "p1", type: "paragraph", text: "Here it is.", tone: "normal", title: null, fallbackText: null },
      empty,
    ],
  });
  assert.equal((repaired.blocks as unknown[]).length, 1);
});

test("a reply that is all empty falls back to the summary text", () => {
  const repaired = repairResponseBlocks({
    summaryText: "Short answer.",
    blocks: [{ id: "t", type: "table", title: null, headers: [], rows: [], caption: null, fallbackText: null }],
  });
  const blocks = repaired.blocks as Array<{ type: string; text: string }>;
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "paragraph");
  assert.equal(blocks[0].text, "Short answer.");
});

test("a reply that opens with a card gets an opening paragraph from the summary", () => {
  const repaired = repairResponseBlocks({
    summaryText: "Your payment is $2,147.",
    blocks: [{ id: "m", type: "metrics", title: null, metrics: [{ id: "a", label: "x", value: "1", unit: null, comparison: null, trend: "unknown", description: null, positive: false }], fallbackText: null }],
  });
  const blocks = repaired.blocks as Array<{ type: string }>;
  assert.equal(blocks[0].type, "paragraph");
  assert.equal(blocks[1].type, "metrics");
});

test("the prompt tells the model to use unlocked cards and never to claim only nine blocks", () => {
  const unlocked = buildAgentV2Instructions(plan("visual", "draw a flowchart"));
  assert.match(unlocked, /Forms active for this request/);
  assert.match(unlocked, /diagram/);
  const basic = buildAgentV2Instructions(plan("chat", "hi"));
  assert.match(basic, /Specialist forms .* are available through skills/);
  assert.match(basic, /Deliver the finished text itself, not a description of it/);
});

test("the prompt carries a catalog of every card and how to unlock it", () => {
  const prompt = buildAgentV2Instructions(plan("chat", "hi"));
  assert.match(prompt, /RENDERABLE CATALOG/);
  for (const id of ["visual-output", "calculator-workflows", "native-content", "financial-planning", "plans-and-scheduling", "document-analysis", "artifact-builder"]) {
    assert.ok(prompt.includes(`- ${id}:`), `catalog is missing ${id}`);
  }
  assert.match(prompt, /agent_skill_search/);
  assert.match(prompt, /diagram/);
  assert.match(prompt, /SOURCES:/);
});

test("an exact duplicate card is dropped and the removal is reported", () => {
  const table = { id: "p1", type: "table", title: null, headers: ["A", "B"], rows: [["1", "2"]], caption: null, fallbackText: null };
  const removed: string[] = [];
  const repaired = repairResponseBlocks({
    summaryText: "Here you go.",
    blocks: [
      { id: "t", type: "paragraph", text: "Here you go.", tone: "normal", title: null, fallbackText: null },
      table,
      { ...table, id: "p2" },
    ],
  }, (types) => removed.push(...types));
  assert.equal((repaired.blocks as unknown[]).length, 2);
  assert.deepEqual(removed, ["table:duplicate"]);
});
