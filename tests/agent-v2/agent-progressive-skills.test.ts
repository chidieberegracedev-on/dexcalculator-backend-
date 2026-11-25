import test from "node:test";
import assert from "node:assert/strict";
import {
  activateAgentSkillInRoutePlan,
  createAgentRoutePlan,
  createRouteResponseSchema,
} from "../../src/server/agent-routing.js";
import { buildAgentV2Instructions } from "../../src/server/agent-prompts.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";
import {
  getAgentSkillAvailability,
  getAgentSkillPackage,
  searchAgentSkills,
} from "../../src/server/agent-skill-manager.js";

const calculatorTools = [
  "calc.list",
  "calc.get_schema",
  "calc.run",
  "calc.save",
];

test("initial route plan exposes only base renderers and no specialist tools or skills", () => {
  for (const route of ["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"] as const) {
    const plan = createAgentRoutePlan({
      route,
      message: route === "calc" ? "Calculate compound interest" : "Help me with this",
      availableToolIds: calculatorTools,
      availableContextIds: ["availableCalculatorIds", "defaultCurrency"],
    });

    assert.deepEqual(plan.skillIds, [], `unexpected preloaded skill on ${route}`);
    assert.deepEqual(plan.toolIds, [], `unexpected preloaded Android tools on ${route}`);
    for (const block of ["heading", "paragraph", "list", "table", "code", "citation", "copy_card", "partial_result", "error_card"]) {
      assert.ok(plan.allowedBlockTypes.includes(block), `${route} missing base block ${block}`);
    }
    for (const specialist of ["interactive_calculator", "calculation_card", "chart", "diagram", "plan_preview", "schedule_preview", "document_summary", "options", "website", "download", "bundle"]) {
      assert.ok(!plan.allowedBlockTypes.includes(specialist), `${route} prematurely enabled ${specialist}`);
    }
  }
});

test("base prompt does not preload specialist renderer instructions", () => {
  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: calculatorTools,
    availableContextIds: ["availableCalculatorIds"],
  });
  const prompt = buildAgentV2Instructions(plan);

  assert.match(prompt, /agent_skill_search/);
  assert.match(prompt, /agent_skill_load/);
  assert.match(prompt, /BASE RENDERING/);
  assert.doesNotMatch(prompt, /INTERACTIVE CALCULATOR:/);
  assert.doesNotMatch(prompt, /CHARTS:/);
  assert.doesNotMatch(prompt, /DIAGRAMS:/);
  assert.doesNotMatch(prompt, /WEBSITE:/);
  assert.doesNotMatch(prompt, /DOCUMENT SUMMARY:/);
});

test("skill search returns metadata only, never specialist instructions", () => {
  const results = searchAgentSkills("calculator", 3);
  assert.ok(results.some((item) => item.id === "calculator-workflows"));
  for (const result of results) {
    assert.equal("instructions" in result, false);
    assert.equal("allowedTools" in result, false);
  }
});

test("loading calculator-workflows adds only its supported blocks and intent-authorized tools", () => {
  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: calculatorTools,
    availableContextIds: ["availableCalculatorIds"],
  });
  const skill = getAgentSkillPackage("calculator-workflows");
  assert.ok(skill);

  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.ok(active.skillIds.includes("calculator-workflows"));
  assert.ok(active.allowedBlockTypes.includes("interactive_calculator"));
  assert.ok(active.allowedBlockTypes.includes("calculation_card"));
  assert.ok(active.toolIds.includes("calc.list"));
  assert.ok(active.toolIds.includes("calc.get_schema"));
  assert.ok(active.toolIds.includes("calc.run"));
  assert.ok(!active.toolIds.includes("calc.save"), "save must remain unavailable without explicit save intent");

  const prompt = buildAgentV2Instructions(active);
  assert.match(prompt, /INTERACTIVE CALCULATOR:/);
  const schema = createRouteResponseSchema(
    AGENT_STRUCTURED_RESPONSE_SCHEMA as Record<string, any>,
    active.route,
    active.allowedBlockTypes,
  ) as any;
  const enabledTypes = schema.properties.blocks.items.anyOf.map((item: any) => item.properties.type.enum[0]);
  assert.ok(enabledTypes.includes("interactive_calculator"));
  assert.ok(enabledTypes.includes("calculation_card"));
  assert.ok(!enabledTypes.includes("website"));
});

test("specialist load fails closed when device prerequisites are missing", () => {
  const availability = getAgentSkillAvailability({
    skillId: "calculator-workflows",
    availableToolIds: ["calc.list"],
    availableContextIds: [],
  });
  assert.equal(availability.ready, false);
  assert.ok(availability.missingTools.includes("calc.get_schema"));
  assert.ok(availability.missingContext.includes("availableCalculatorIds"));
});

test("app-control stays unavailable until searched and loaded, and writes remain intent-gated", () => {
  const plan = createAgentRoutePlan({
    route: "app",
    message: "Open the calculator",
    availableToolIds: [
      "app.navigate", "app.open_calculator", "app.get_capabilities",
      "settings.get", "settings.set_theme",
    ],
    availableContextIds: ["availableToolIds"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(plan.toolIds, []);

  const skill = getAgentSkillPackage("app-control");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.ok(active.toolIds.includes("app.navigate"));
  assert.ok(active.toolIds.includes("app.open_calculator"));
  assert.ok(active.toolIds.includes("app.get_capabilities"));
  assert.ok(active.toolIds.includes("settings.get"));
  assert.ok(!active.toolIds.includes("settings.set_theme"));
});
