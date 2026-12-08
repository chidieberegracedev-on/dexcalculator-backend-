import test from "node:test";
import assert from "node:assert/strict";
import {
  createRouteClassifierSchema, inferAgentRoute, needsModelRouter, parseRouteSkills,
} from "../../src/server/agent-routing.js";
import { buildRouterInstructions, selectModelChosenSkills } from "../../src/server/agent-skill-manager.js";

const decide = (message: string, extra: Record<string, unknown> = {}) =>
  needsModelRouter({ message, deterministic: inferAgentRoute({ message }), ...extra });

test("greetings skip the router, everything substantive goes to the model router", () => {
  assert.equal(decide("whatsup"), false);
  assert.equal(decide("how are you"), false);
  assert.equal(decide("create a inspirational post i can post in linkedin"), true);
  assert.equal(decide("what is 15% of 4000"), true);
  assert.equal(decide("help me plan for a house"), true);
});

test("explicit builds, attachments and tool results bypass the router", () => {
  assert.equal(decide("create a landing page i can host for my catering business"), false);
  assert.equal(decide("create a pdf of how to bake"), false);
  assert.equal(decide("summarise this", { hasAttachments: true }), false);
  assert.equal(decide("continue", { hasToolResults: true }), false);
});

test("router schema lists real skills and caps the selection", () => {
  const schema: any = createRouteClassifierSchema(["native-content", "visual-output"]);
  assert.deepEqual(schema.properties.skills.items.enum, ["native-content", "visual-output"]);
  assert.equal(schema.properties.skills.maxItems, 2);
  assert.ok(schema.required.includes("skills"));
  assert.deepEqual(parseRouteSkills({ skills: ["native-content", "native-content", "x", 4] }), ["native-content", "x"]);
});

test("model-chosen skills respect the route and never include the builder", () => {
  const base = { availableToolIds: [] as string[], availableContextIds: [] as string[] };
  assert.deepEqual(selectModelChosenSkills({ route: "chat", skillIds: ["native-content"], ...base }).map((p) => p.skill.id), ["native-content"]);
  assert.deepEqual(selectModelChosenSkills({ route: "chat", skillIds: ["visual-output"], ...base }), []);
  assert.deepEqual(selectModelChosenSkills({ route: "build", skillIds: ["artifact-builder"], ...base }), []);
});

test("router instructions describe every route and tell it text for posting is chat + native-content", () => {
  const text = buildRouterInstructions();
  for (const route of ["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"]) assert.ok(text.includes(route));
  assert.match(text, /LinkedIn post/);
  assert.match(text, /native-content/);
});

test("prompts tell the model to deliver postable text and that every card can be loaded", async () => {
  const { buildRenderableCatalog } = await import("../../src/server/agent-prompts.js");
  const catalog = buildRenderableCatalog();
  assert.match(catalog, /agent_skill_load directly/);
  assert.match(catalog, /Never say only the basic blocks are enabled/);
});
