import test from "node:test";
import assert from "node:assert/strict";
import Ajv from "ajv";
import {
  activateAgentSkillInRoutePlan,
  createAgentRoutePlan,
  createRouteResponseSchema,
  getRouteSchemaSize,
  inferAgentRoute,
  isAgentRoutePlan,
  type AgentRoute,
} from "../../src/server/agent-routing.js";
import { buildAgentV2Instructions } from "../../src/server/agent-prompts.js";
import { ANDROID_TOOL_IDS } from "../../src/server/agent-tool-catalog.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";
import { getAgentSkillPackage, getAgentSkillAvailability } from "../../src/server/agent-skill-manager.js";

const ajv = new Ajv({ allErrors: true, strict: false });

test("router: each blueprint request type selects its expected route", () => {
  const cases: Array<[string, AgentRoute]> = [
    ["Hello there", "chat"],
    ["Calculate compound interest", "calc"],
    ["Create a financial plan", "plan"],
    ["Create milestones for my debt payoff", "plan"],
    ["Remind me tomorrow", "schedule"],
    ["Summarize this uploaded document", "document"],
    ["Show the revenue as a chart", "visual"],
    ["Build a website for my store", "build"],
    ["Open the tax calculator", "app"],
    ["Change my default currency", "app"],
  ];
  for (const [message, expected] of cases) {
    assert.equal(inferAgentRoute({ message }).route, expected, message);
  }
});

test("router: attachments take priority over message keywords", () => {
  assert.deepEqual(inferAgentRoute({
    message: "Build a website from this attachment",
    hasAttachments: true,
  }), { route: "document", confidence: "high" });
});

test("router: ambiguous longer requests are marked for fast classification", () => {
  const result = inferAgentRoute({
    message: "I need help organizing my income and expenses so that I can understand where my money goes and what changes I should make.",
  });
  assert.equal(result.confidence, "low");
});

test("tool subsets: loaded calculator skill intersects route permissions and device tools", () => {
  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate my monthly repayment",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "plan.delete", "saved.delete", "invented.tool"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(plan.toolIds, []);
  const skill = getAgentSkillPackage("calculator-workflows");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.deepEqual(active.toolIds, ["calc.list", "calc.get_schema", "calc.run"]);
});

test("tool subsets: saving is exposed only when the user explicitly asks to save", () => {
  const ordinary = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const save = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest and save the result",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const skill = getAgentSkillPackage("calculator-workflows");
  assert.ok(skill);
  const ordinaryActive = activateAgentSkillInRoutePlan(ordinary, skill);
  const saveActive = activateAgentSkillInRoutePlan(save, skill);
  assert.deepEqual(ordinaryActive.toolIds, ["calc.list", "calc.get_schema", "calc.run"]);
  assert.deepEqual(saveActive.toolIds, ["calc.list", "calc.get_schema", "calc.run", "calc.save"]);
});

test("skills: explicit load checks required tools and context before activation", () => {
  const missing = getAgentSkillAvailability({
    skillId: "calculator-workflows",
    availableToolIds: ["calc.run"],
    availableContextIds: [],
  });
  const ready = getAgentSkillAvailability({
    skillId: "calculator-workflows",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingTools.includes("calc.get_schema"));
  assert.ok(missing.missingContext.includes("availableCalculatorIds"));
  assert.equal(ready.ready, true);
  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.deepEqual(plan.skillIds, []);
  const skill = getAgentSkillPackage("calculator-workflows");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.ok(active.skillIds.includes("calculator-workflows"));
  assert.deepEqual(active.toolIds, ["calc.list", "calc.get_schema", "calc.run"]);
});

test("tool subsets: reminder creation is exposed only after explicit scheduling skill load", () => {
  const plan = createAgentRoutePlan({
    route: "schedule",
    message: "Remind me tomorrow at 9am",
    availableToolIds: ["calendar.list_upcoming", "calendar.search", "calendar.create_reminder"],
    availableContextIds: ["timezone"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(plan.toolIds, []);
  const skill = getAgentSkillPackage("plans-and-scheduling");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.deepEqual(active.toolIds, ["calendar.list_upcoming", "calendar.search", "calendar.create_reminder"]);
});

test("tool subsets: explicit financial-planning load exposes read tools but not writes", () => {
  const plan = createAgentRoutePlan({
    route: "plan",
    message: "Explain how budgeting and financial planning work",
    availableToolIds: ["plan.list", "plan.get_detail", "plan.create", "plan.delete"],
    availableContextIds: ["defaultCurrency"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(plan.toolIds, []);
  const skill = getAgentSkillPackage("financial-planning");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.deepEqual(active.toolIds, ["plan.list", "plan.get_detail"]);
});

test("tool subsets: destructive tools require explicit destructive wording", () => {
  const ordinary = createAgentRoutePlan({
    route: "plan",
    message: "Show my plans",
    availableToolIds: ["plan.list", "plan.get_detail", "plan.delete"],
    availableContextIds: ["defaultCurrency"],
  });
  const explicit = createAgentRoutePlan({
    route: "plan",
    message: "Delete my old plan",
    availableToolIds: ["plan.list", "plan.get_detail", "plan.delete"],
    availableContextIds: ["defaultCurrency"],
  });
  const skill = getAgentSkillPackage("financial-planning");
  assert.ok(skill);
  const ordinaryActive = activateAgentSkillInRoutePlan(ordinary, skill);
  const explicitActive = activateAgentSkillInRoutePlan(explicit, skill);
  assert.deepEqual(ordinaryActive.toolIds, ["plan.list", "plan.get_detail"]);
  assert.deepEqual(explicitActive.toolIds, ["plan.list", "plan.get_detail", "plan.delete"]);
});

test("tool subsets: chat, documents and builds do not expose Android tools", () => {
  for (const route of ["chat", "document", "build"] as const) {
    const plan = createAgentRoutePlan({
      route,
      message: "Do the task",
      availableToolIds: [...ANDROID_TOOL_IDS],
    });
    assert.deepEqual(plan.toolIds, [], route);
  }
});

test("tool subsets: explicit app-control load never receives unrelated plan deletion tools", () => {
  const plan = createAgentRoutePlan({
    route: "app",
    message: "Open calculator",
    availableToolIds: [...ANDROID_TOOL_IDS],
    availableContextIds: ["availableToolIds"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(plan.toolIds, []);
  const skill = getAgentSkillPackage("app-control");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.ok(active.skillIds.includes("app-control"));
  assert.ok(active.toolIds.includes("app.open_calculator"));
  assert.ok(!active.toolIds.includes("plan.delete"));
  assert.ok(!active.toolIds.includes("saved.delete"));
});

test("schema subsets: each route receives only its declared blocks plus universal fallbacks", () => {
  for (const route of ["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"] as const) {
    const schema = createRouteResponseSchema(
      AGENT_STRUCTURED_RESPONSE_SCHEMA as Record<string, any>,
      route,
    );
    const types = schema.properties.blocks.items.anyOf.flatMap(
      (variant: any) => variant.properties.type.enum,
    );
    assert.ok(types.includes("partial_result"), route);
    assert.ok(types.includes("error_card"), route);
    assert.ok(types.includes("paragraph"), route);
    assert.ok(types.every((type: string) => type === "partial_result" || type === "error_card"
      || (createAgentRoutePlan({ route, availableToolIds: [] }).allowedBlockTypes.includes(type))), route);
    assert.doesNotThrow(() => ajv.compile(schema), route);
  }
});

test("schema subsets: a chat schema is materially smaller than the full renderer schema", () => {
  const fullSize = getRouteSchemaSize(AGENT_STRUCTURED_RESPONSE_SCHEMA);
  const chatSchema = createRouteResponseSchema(
    AGENT_STRUCTURED_RESPONSE_SCHEMA as Record<string, any>,
    "chat",
  );
  const chatSize = getRouteSchemaSize(chatSchema);
  assert.ok(chatSize < fullSize * 0.4, `chat schema ratio was ${(chatSize / fullSize).toFixed(3)}`);
});

test("prompt modules: greetings do not load calculator, visual or artifact instructions", () => {
  const plan = createAgentRoutePlan({ route: "chat", message: "Hello", availableToolIds: [] });
  const prompt = buildAgentV2Instructions(plan);
  assert.match(prompt, /HOW TO COMMUNICATE/);
  assert.doesNotMatch(prompt, /INTERACTIVE CALCULATOR/);
  assert.doesNotMatch(prompt, /CHARTS:/);
  assert.doesNotMatch(prompt, /WEBSITE:/);
});

test("prompt modules: routes load only the renderer instructions they need", () => {
  const visualPlan = createAgentRoutePlan({
    route: "visual", message: "Make a chart", availableToolIds: [],
  });
  const artifactPlan = createAgentRoutePlan({
    route: "build", message: "Build a site", availableToolIds: [],
  });
  const visualSkill = getAgentSkillPackage("visual-output");
  const artifactSkill = getAgentSkillPackage("artifact-builder");
  assert.ok(visualSkill && artifactSkill);
  const visual = buildAgentV2Instructions(activateAgentSkillInRoutePlan(visualPlan, visualSkill));
  const artifact = buildAgentV2Instructions(activateAgentSkillInRoutePlan(artifactPlan, artifactSkill));
  assert.match(visual, /CHARTS:/);
  assert.match(visual, /DIAGRAMS:/);
  assert.doesNotMatch(visual, /WEBSITE:/);
  assert.match(artifact, /WEBSITE:/);
  assert.doesNotMatch(artifact, /CHARTS:/);
});

test("plan metadata is safe to persist and validate for tool continuations", () => {
  const plan = createAgentRoutePlan({
    route: "plan", message: "Create a financial plan", availableToolIds: ["plan.create"],
  });
  assert.equal(isAgentRoutePlan(JSON.parse(JSON.stringify(plan))), true);
  assert.equal(isAgentRoutePlan({ ...plan, toolIds: ["plan.delete", "unknown.tool"] }), false);
});
