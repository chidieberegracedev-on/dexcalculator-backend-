import test, { after } from "node:test";
import assert from "node:assert/strict";
import {
  createRouteClassifierSchema, inferAgentRoute, isModelRouterEnabled, isSmallTalk, needsModelRouter, parseRouteSkills,
} from "../../src/server/agent-routing.js";
import { buildRouterInstructions, selectModelChosenSkills } from "../../src/server/agent-skill-manager.js";

const decide = (message: string, extra: Record<string, unknown> = {}) =>
  needsModelRouter({ message, deterministic: inferAgentRoute({ message }), ...extra });

test("the model router is OFF by default: the assistant discovers skills itself", () => {
  assert.equal(isModelRouterEnabled({}), false);
  assert.equal(decide("create a inspirational post i can post in linkedin"), false);
  assert.equal(decide("what is 15% of 4000"), false);
  assert.equal(decide("whatsup"), false);
});

test("AGENT_MODEL_ROUTER=on restores the old behaviour: greetings skip it, everything substantive uses it", () => {
  const before = process.env.AGENT_MODEL_ROUTER;
  process.env.AGENT_MODEL_ROUTER = "on";
  try {
    assert.equal(isModelRouterEnabled(), true);
    assert.equal(decide("whatsup"), false);
    assert.equal(decide("how are you"), false);
    assert.equal(decide("create a inspirational post i can post in linkedin"), true);
    assert.equal(decide("what is 15% of 4000"), true);
    assert.equal(decide("create a pdf of how to bake"), false);
  } finally {
    if (before === undefined) delete process.env.AGENT_MODEL_ROUTER; else process.env.AGENT_MODEL_ROUTER = before;
  }
});

test("small talk is recognised on its own, independent of the router", () => {
  assert.equal(isSmallTalk("hi"), true);
  assert.equal(isSmallTalk("how are you"), true);
  assert.equal(isSmallTalk("what is the tallest building in the world"), false);
  assert.equal(isSmallTalk("hi 5000"), false);
});

test("explicit builds, attachments and tool results bypass the router", () => {
  process.env.AGENT_MODEL_ROUTER = "on";
  after(() => { delete process.env.AGENT_MODEL_ROUTER; });
  assert.equal(decide("create a landing page i can host for my catering business"), false);
  assert.equal(decide("create a pdf of how to bake"), false);
  assert.equal(decide("summarise this", { hasAttachments: true }), false);
  assert.equal(decide("continue", { hasToolResults: true }), false);
});

test("router schema lists real skills and caps the selection", () => {
  const schema: any = createRouteClassifierSchema(["native-content", "visual-output"]);
  assert.deepEqual(schema.properties.skills.items.enum, ["native-content", "visual-output"]);
  assert.equal(schema.properties.skills.maxItems, 3);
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
  assert.match(catalog, /agent_skill_load/);
  assert.match(catalog, /Nothing here is a limitation/);
  assert.match(catalog, /first step/);
});
