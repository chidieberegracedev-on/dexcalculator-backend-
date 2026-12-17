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

test("specialist route plans start with base renderers and keep skills unloaded", () => {
  const calc = createAgentRoutePlan({
    route: "calc", message: "Calculate compound interest",
    availableToolIds: calculatorTools,
    availableContextIds: ["availableCalculatorIds", "defaultCurrency"],
  });
  assert.deepEqual(calc.skillIds, []);
  assert.ok(!calc.allowedBlockTypes.includes("calculation_card"));
  assert.ok(!calc.allowedBlockTypes.includes("table"), "table blocks are suspended on calc");
  assert.deepEqual(calc.toolIds, []);

  const visual = createAgentRoutePlan({ route: "visual", message: "Draw a flowchart", availableToolIds: [] });
  assert.deepEqual(visual.skillIds, []);
  assert.ok(!visual.allowedBlockTypes.includes("diagram"));
  assert.ok(visual.allowedBlockTypes.includes("table"), "table remains enabled outside calc");

  const missingCalcContext = createAgentRoutePlan({
    route: "calc", message: "Calculate interest",
    availableToolIds: calculatorTools,
    availableContextIds: [],
  });
  assert.deepEqual(missingCalcContext.skillIds, []);

  const chat = createAgentRoutePlan({ route: "chat", message: "hi", availableToolIds: [] });
  assert.deepEqual(chat.skillIds, []);
  assert.deepEqual(chat.allowedBlockTypes.filter((item) => ["draft","recipe","map","images","sports","election","connector","action_buttons"].includes(item)), []);

  const email = createAgentRoutePlan({ route: "chat", message: "Write an email to a client", availableToolIds: [] });
  assert.deepEqual(email.skillIds, []);
  assert.ok(!email.allowedBlockTypes.includes("draft"));
  assert.ok(!email.allowedBlockTypes.includes("action_buttons"));
});

test("base route prompt omits specialist renderer instructions until a skill is explicitly loaded", () => {
  const plan = createAgentRoutePlan({
    route: "calc", message: "Calculate compound interest",
    availableToolIds: calculatorTools,
    availableContextIds: ["availableCalculatorIds"],
  });
  const basePrompt = buildAgentV2Instructions(plan);
  assert.match(basePrompt, /HOW TO COMMUNICATE/);
  assert.doesNotMatch(basePrompt, /INTERACTIVE CALCULATOR:/);
  assert.doesNotMatch(basePrompt, /CALCULATION CARD:/);
  assert.match(basePrompt, /table blocks are suspended on this route/i);

  const skill = getAgentSkillPackage("calculator-workflows");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill);
  const activePrompt = buildAgentV2Instructions(active);
  assert.match(activePrompt, /INTERACTIVE CALCULATOR:/);
  assert.match(activePrompt, /CALCULATION CARD:/);
  assert.match(activePrompt, /TEMPORARY CALCULATOR FORMATTING TEST/);
  assert.doesNotMatch(activePrompt, /The initial response schema permits only/);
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
  assert.ok(!active.allowedBlockTypes.includes("table"), "calculator skill cannot re-enable tables");
  assert.ok(active.toolIds.includes("calc.list"));
  assert.ok(active.toolIds.includes("calc.get_schema"));
  assert.ok(active.toolIds.includes("calc.run"));
  assert.ok(!active.toolIds.includes("calc.save"), "save must remain unavailable without explicit save intent");

  const prompt = buildAgentV2Instructions(active);
  assert.match(prompt, /INTERACTIVE CALCULATOR:/);
  const schema = createRouteResponseSchema(
    AGENT_STRUCTURED_RESPONSE_SCHEMA as Record<string, any>,
    active.route,
    [...active.allowedBlockTypes, "table"],
  ) as any;
  const enabledTypes = schema.properties.blocks.items.anyOf.map((item: any) => item.properties.type.enum[0]);
  assert.ok(enabledTypes.includes("interactive_calculator"));
  assert.ok(enabledTypes.includes("calculation_card"));
  assert.ok(!enabledTypes.includes("table"), "route schema must reject tables even if a caller attempts to re-enable them");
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

test("app-control remains unloaded until explicit skill activation while writes remain intent-gated", () => {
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
  assert.ok(active.skillIds.includes("app-control"));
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

import { ALWAYS_ON_SKILL_IDS, applyAlwaysOnSkills } from "../../src/server/agent-skill-manager.js";
import { createRouteResponseSchema } from "../../src/server/agent-routing.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";

test("communication skills are active from the first call, so pictures, cards and charts are allowed straight away", () => {
  const plan = applyAlwaysOnSkills(
    createAgentRoutePlan({ route: "chat", message: "what is the tallest building in the world", availableToolIds: [] }),
    { YOUTUBE_DATA_API_KEY: "k" },
  );
  for (const id of ALWAYS_ON_SKILL_IDS) assert.ok(plan.skillIds.includes(id), id);
  for (const block of ["svg_illustration", "html_card", "media_list", "images", "chart", "diagram", "draft", "citation"]) {
    assert.ok(plan.allowedBlockTypes.includes(block), `${block} must be allowed on the first call`);
  }
  assert.deepEqual(plan.toolIds, [], "communication skills never enable phone tools");
  const schema: any = createRouteResponseSchema(AGENT_STRUCTURED_RESPONSE_SCHEMA as any, "chat", plan.allowedBlockTypes);
  const types = schema.properties.blocks.items.anyOf.map((v: any) => v.properties.type.enum[0]);
  assert.ok(types.includes("svg_illustration") && types.includes("html_card") && types.includes("media_list"));
  const instructions = buildAgentV2Instructions(plan);
  assert.match(instructions, /SVG|svg_illustration/);
  assert.match(instructions, /HTML card/);
});

test("specialist skills stay on demand, YouTube guidance needs its API key, and the preload can be switched off", () => {
  const base = createAgentRoutePlan({ route: "chat", message: "hello", availableToolIds: [] });
  const plan = applyAlwaysOnSkills(base, {});
  for (const id of ["app-control", "calculator-workflows", "document-analysis", "financial-planning", "plans-and-scheduling", "artifact-builder"]) {
    assert.ok(!plan.skillIds.includes(id), `${id} must not be preloaded`);
  }
  assert.ok(!plan.skillIds.includes("youtube-research"), "no YouTube key, no YouTube guidance");
  assert.deepEqual(applyAlwaysOnSkills(base, { AGENT_ALWAYS_ON_SKILLS: "off" }).skillIds, []);
  // The builder and phone-action routes stay lean.
  for (const route of ["build", "app", "schedule"] as const) {
    assert.deepEqual(applyAlwaysOnSkills(createAgentRoutePlan({ route, message: "x", availableToolIds: [] }), {}).skillIds, []);
  }
});
