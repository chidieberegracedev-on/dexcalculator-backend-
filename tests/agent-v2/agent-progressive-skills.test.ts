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

test("primary route skills auto-activate only when device prerequisites are ready", () => {
  const calc = createAgentRoutePlan({
    route: "calc", message: "Calculate compound interest",
    availableToolIds: calculatorTools,
    availableContextIds: ["availableCalculatorIds", "defaultCurrency"],
  });
  assert.ok(calc.skillIds.includes("calculator-workflows"));
  assert.ok(calc.allowedBlockTypes.includes("calculation_card"));
  assert.ok(calc.toolIds.includes("calc.run"));

  const visual = createAgentRoutePlan({ route: "visual", message: "Draw a flowchart", availableToolIds: [] });
  assert.ok(visual.skillIds.includes("visual-output"));
  assert.ok(visual.allowedBlockTypes.includes("diagram"));

  const missingCalcContext = createAgentRoutePlan({
    route: "calc", message: "Calculate interest",
    availableToolIds: calculatorTools,
    availableContextIds: [],
  });
  assert.deepEqual(missingCalcContext.skillIds, []);
  assert.match(missingCalcContext.skillAvailabilityNote ?? "", /availableCalculatorIds/);

  const chat = createAgentRoutePlan({ route: "chat", message: "hi", availableToolIds: [] });
  assert.deepEqual(chat.skillIds, []);
  assert.deepEqual(chat.allowedBlockTypes.filter((item) => ["draft","recipe","map","images","sports","election","connector","action_buttons"].includes(item)), []);

  const email = createAgentRoutePlan({ route: "chat", message: "Write an email to a client", availableToolIds: [] });
  assert.ok(email.skillIds.includes("native-content"));
  assert.ok(email.allowedBlockTypes.includes("draft"));
  assert.ok(email.allowedBlockTypes.includes("action_buttons"));
});

test("auto-activated route prompt includes relevant specialist renderer instructions", () => {
  const plan = createAgentRoutePlan({
    route: "calc", message: "Calculate compound interest",
    availableToolIds: calculatorTools,
    availableContextIds: ["availableCalculatorIds"],
  });
  const prompt = buildAgentV2Instructions(plan);
  assert.match(prompt, /BASE RENDERING/);
  assert.match(prompt, /Prefer its relevant card/);
  assert.match(prompt, /INTERACTIVE CALCULATOR:/);
  assert.match(prompt, /CALCULATION CARD:/);
  assert.doesNotMatch(prompt, /The initial response schema permits only/);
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

test("app-control auto-activates on its route while writes remain intent-gated", () => {
  const plan = createAgentRoutePlan({
    route: "app",
    message: "Open the calculator",
    availableToolIds: [
      "app.navigate", "app.open_calculator", "app.get_capabilities",
      "settings.get", "settings.set_theme",
    ],
    availableContextIds: ["availableToolIds"],
  });
  assert.ok(plan.skillIds.includes("app-control"));
  assert.ok(plan.toolIds.includes("app.navigate"));
  assert.ok(plan.toolIds.includes("app.open_calculator"));
  assert.ok(plan.toolIds.includes("app.get_capabilities"));
  assert.ok(plan.toolIds.includes("settings.get"));
  assert.ok(!plan.toolIds.includes("settings.set_theme"));

  const skill = getAgentSkillPackage("app-control");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  assert.ok(active.toolIds.includes("app.navigate"));
  assert.ok(active.toolIds.includes("app.open_calculator"));
  assert.ok(active.toolIds.includes("app.get_capabilities"));
  assert.ok(active.toolIds.includes("settings.get"));
  assert.ok(!active.toolIds.includes("settings.set_theme"));
});


test("skill search resolves audit synonyms and boosts the current route", () => {
  const cases: Array<[string, string, string | undefined]> = [
    ["flowchart", "visual-output", "visual"],
    ["chart my savings", "visual-output", "visual"],
    ["draw a diagram of a loan application", "visual-output", "visual"],
    ["reminder", "plans-and-scheduling", "schedule"],
    ["recipe", "native-content", "chat"],
    ["mortgage", "calculator-workflows", "calc"],
    ["PDF guide", "artifact-builder", "build"],
  ];
  for (const [query, expected, route] of cases) {
    assert.equal(searchAgentSkills(query, 3, route)[0]?.id, expected, query);
  }
  assert.equal(searchAgentSkills("unmatched specialist request", 3, "schedule")[0]?.id, "plans-and-scheduling");
});
