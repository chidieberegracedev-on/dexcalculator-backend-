import test from "node:test";
import assert from "node:assert/strict";
import { AGENT_SKILL_PACKAGES } from "../../src/server/agent-skills.generated.js";
import {
  buildActiveSkillInstructions,
  collectAvailableSkillContextIds,
  getAgentSkillRegistry,
} from "../../src/server/agent-skill-manager.js";
import { createAgentRoutePlan, inferAgentRoute } from "../../src/server/agent-routing.js";
import { buildAgentV2Instructions } from "../../src/server/agent-prompts.js";
import { ANDROID_TOOL_IDS } from "../../src/server/agent-tool-catalog.js";
import { searchAgentSkills, getAgentSkillAvailability } from "../../src/server/agent-skill-manager.js";
import { activateAgentSkillInRoutePlan, createRouteResponseSchema } from "../../src/server/agent-routing.js";
import { executeAgentSkillToolCall, getAgentSkillToolDeclarations, parseAgentSkillToolCalls } from "../../src/server/agent-skill-tools.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";
import {
  ANDROID_TOOL_ARGUMENT_SCHEMA_COUNT,
  getAndroidToolArgumentSchemas,
  getAndroidToolRiskClassification,
  hasCompleteAndroidToolArgumentSchemas,
  validateAndroidToolArguments,
} from "../../src/server/agent-tool-arguments.js";

test("skill packages: every Android tool allowlist entry belongs to the canonical registry", () => {
  for (const skill of AGENT_SKILL_PACKAGES) {
    for (const toolId of [...skill.requiresTools, ...skill.allowedTools]) {
      assert.ok((ANDROID_TOOL_IDS as readonly string[]).includes(toolId), `${skill.id} references unknown Android tool ${toolId}`);
    }
  }
});

test("skill packages: eleven versioned packages have unique IDs and bounded prompt budgets", () => {
  assert.equal(AGENT_SKILL_PACKAGES.length, 11);
  const ids = AGENT_SKILL_PACKAGES.map((skill) => skill.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const skill of AGENT_SKILL_PACKAGES) {
    assert.ok(skill.version.length > 0, skill.id);
    assert.ok(skill.instructions.length > 0, skill.id);
    assert.ok(skill.tokenBudget >= 100 && skill.tokenBudget <= 1800, skill.id);
  }
});

test("skill activation: calculator workflow loads only after registered context and exact tools are confirmed", () => {
  const missingContext = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
  });
  assert.deepEqual(missingContext.skillIds, []);
  assert.deepEqual(missingContext.toolIds, []);
  assert.equal(getAgentSkillAvailability({
    skillId: "calculator-workflows",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: [],
  }).ready, false);

  const initial = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.deepEqual(initial.skillIds, []);
  assert.deepEqual(initial.toolIds, []);
  assert.equal(getAgentSkillAvailability({
    skillId: "calculator-workflows",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  }).ready, true);
  const skill = AGENT_SKILL_PACKAGES.find((item) => item.id === "calculator-workflows");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(initial, skill!);
  assert.deepEqual(active.skillIds, ["calculator-workflows"]);
  assert.deepEqual(active.toolIds, ["calc.list", "calc.get_schema", "calc.run"]);
  assert.equal(active.skillVersions?.["calculator-workflows"], skill!.version);
});

test("skill allowlists: a route exposes tools only after its skill is explicitly activated", () => {
  const plan = createAgentRoutePlan({
    route: "app",
    message: "Open the tax calculator",
    availableToolIds: ["app.get_capabilities", "app.open_calculator", "plan.delete", "saved.delete"],
    availableContextIds: ["availableToolIds"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(plan.toolIds, []);
  const skill = AGENT_SKILL_PACKAGES.find((item) => item.id === "app-control");
  assert.ok(skill);
  const active = activateAgentSkillInRoutePlan(plan, skill!);
  assert.deepEqual(active.skillIds, ["app-control"]);
  assert.ok(active.toolIds.includes("app.open_calculator"));
  assert.ok(!active.toolIds.includes("plan.delete"));
  assert.ok(!active.toolIds.includes("saved.delete"));
});

test("skill allowlists: calculator save remains hidden until the user asks to save", () => {
  const ordinary = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const explicit = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest and save the result",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const calculatorSkill = AGENT_SKILL_PACKAGES.find((item) => item.id === "calculator-workflows");
  assert.ok(calculatorSkill);
  const ordinaryActive = activateAgentSkillInRoutePlan(ordinary, calculatorSkill!);
  const explicitActive = activateAgentSkillInRoutePlan(explicit, calculatorSkill!);
  assert.ok(!ordinaryActive.toolIds.includes("calc.save"));
  assert.ok(explicitActive.toolIds.includes("calc.save"));
});

test("skill activation: document analysis requires attachment context before explicit loading", () => {
  const withoutAttachment = createAgentRoutePlan({
    route: "document",
    message: "Summarize this document",
    availableToolIds: [],
  });
  const withAttachment = createAgentRoutePlan({
    route: "document",
    message: "Summarize this document",
    availableToolIds: [],
    availableContextIds: ["attachmentManifest"],
  });
  assert.deepEqual(withoutAttachment.skillIds, []);
  assert.deepEqual(withAttachment.skillIds, []);
  const documentSkill = AGENT_SKILL_PACKAGES.find((item) => item.id === "document-analysis");
  assert.ok(documentSkill);
  const unavailable = getAgentSkillAvailability({
    skillId: documentSkill.id,
    availableToolIds: [],
    availableContextIds: withoutAttachment.availableContextIds ?? [],
  });
  const available = getAgentSkillAvailability({
    skillId: documentSkill.id,
    availableToolIds: [],
    availableContextIds: withAttachment.availableContextIds ?? [],
  });
  assert.equal(unavailable.ready, false);
  assert.ok(unavailable.missingContext.includes("attachmentManifest"));
  assert.equal(available.ready, true);
  const active = activateAgentSkillInRoutePlan(withAttachment, documentSkill);
  assert.ok(active.skillIds.includes("document-analysis"));
});

test("skill activation: planning and scheduling load only after baseline tools and context are confirmed", () => {
  const plan = createAgentRoutePlan({
    route: "plan",
    message: "Create a financial plan",
    availableToolIds: ["plan.list", "plan.get_detail", "plan.create"],
    availableContextIds: ["defaultCurrency"],
  });
  const schedule = createAgentRoutePlan({
    route: "schedule",
    message: "Remind me tomorrow at 9am",
    availableToolIds: ["calendar.list_upcoming", "calendar.search", "calendar.create_reminder"],
    availableContextIds: ["timezone"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.deepEqual(schedule.skillIds, []);
  const planningSkill = AGENT_SKILL_PACKAGES.find((item) => item.id === "financial-planning");
  const schedulingSkill = AGENT_SKILL_PACKAGES.find((item) => item.id === "plans-and-scheduling");
  assert.ok(planningSkill && schedulingSkill);
  const activePlan = activateAgentSkillInRoutePlan(plan, planningSkill);
  const activeSchedule = activateAgentSkillInRoutePlan(schedule, schedulingSkill);
  assert.ok(activePlan.skillIds.includes("financial-planning"));
  assert.ok(activeSchedule.skillIds.includes("plans-and-scheduling"));
  assert.ok(activePlan.toolIds.includes("plan.create"));
  assert.ok(activeSchedule.toolIds.includes("calendar.create_reminder"));
});

test("skill response blocks: explicit skill activation is intersected with its route schema", () => {
  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.deepEqual(plan.skillIds, []);
  assert.ok(!plan.allowedBlockTypes.includes("interactive_calculator"));
  assert.ok(!plan.allowedBlockTypes.includes("calculation_card"));
  assert.ok(plan.allowedBlockTypes.includes("heading"));
  assert.ok(plan.allowedBlockTypes.includes("partial_result"));
  assert.ok(plan.allowedBlockTypes.includes("error_card"));
  assert.ok(plan.allowedBlockTypes.includes("copy_card"));
  const calculatorSkill = AGENT_SKILL_PACKAGES.find((item) => item.id === "calculator-workflows");
  assert.ok(calculatorSkill);
  const active = activateAgentSkillInRoutePlan(plan, calculatorSkill!);
  assert.ok(active.skillIds.includes("calculator-workflows"));
  assert.ok(active.allowedBlockTypes.includes("interactive_calculator"));
  assert.ok(active.allowedBlockTypes.includes("calculation_card"));
});

test("skill prompts: only active skill content is loaded into the current prompt", () => {
  const instructions = buildActiveSkillInstructions(["calculator-workflows"]);
  assert.equal(instructions.length, 1);
  assert.match(instructions[0], /ACTIVE SKILL: calculator-workflows/);
  assert.doesNotMatch(instructions[0], /FINANCIAL PLANNING WORKFLOW/);

  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate my loan interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const calculatorSkill = AGENT_SKILL_PACKAGES.find((item) => item.id === "calculator-workflows");
  assert.ok(calculatorSkill);
  const prompt = buildAgentV2Instructions(activateAgentSkillInRoutePlan(plan, calculatorSkill!));
  assert.match(prompt, /ACTIVE SKILL: calculator-workflows/);
  assert.doesNotMatch(prompt, /ACTIVE SKILL: artifact-builder/);
});

test("device context detection: only present capabilities are exposed as skill prerequisites", () => {
  const ids = collectAvailableSkillContextIds({
    clientContext: {
      availableToolIds: ["calc.run"],
      availableCalculatorIds: ["compound_interest"],
      timezone: "Africa/Lagos",
      defaultCurrency: "NGN",
    },
    hasAttachments: true,
    message: "Chart revenue 2024 100 and 2025 150",
  });
  assert.ok(ids.includes("availableToolIds"));
  assert.ok(ids.includes("availableCalculatorIds"));
  assert.ok(ids.includes("timezone"));
  assert.ok(ids.includes("defaultCurrency"));
  assert.ok(ids.includes("attachmentManifest"));
  assert.ok(ids.includes("numericData"));
});

test("skill registry: readiness is unknown without device context and exact when supplied", () => {
  const unknown = getAgentSkillRegistry();
  assert.equal(unknown[0].readiness, "unknown");
  assert.equal(unknown[0].enabledForDevice, null);

  const ready = getAgentSkillRegistry({
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  }).find((skill) => skill.id === "calculator-workflows");
  assert.equal(ready?.readiness, "enabled");
  assert.equal(ready?.enabledForDevice, true);
  assert.deepEqual(ready?.missingTools, []);
  assert.deepEqual(ready?.missingContext, []);

  const blocked = getAgentSkillRegistry({
    availableToolIds: ["calc.run"],
    availableContextIds: [],
  }).find((skill) => skill.id === "calculator-workflows");
  assert.equal(blocked?.readiness, "disabled");
  assert.ok(blocked?.missingTools.includes("calc.list"));
  assert.ok(blocked?.missingContext.includes("availableCalculatorIds"));
});


test("Android registry mirror: all 50 tool IDs have parameter schemas and matching risk classifications", () => {
  assert.equal(ANDROID_TOOL_ARGUMENT_SCHEMA_COUNT, 50);
  assert.equal(hasCompleteAndroidToolArgumentSchemas(), true);
  const schemas = getAndroidToolArgumentSchemas();
  assert.equal(Object.keys(schemas).length, ANDROID_TOOL_IDS.length);
  for (const toolId of ANDROID_TOOL_IDS) {
    assert.ok(schemas[toolId], `missing schema for ${toolId}`);
    assert.equal(schemas[toolId].additionalProperties, false);
    assert.equal(schemas[toolId].riskClassification, getAndroidToolRiskClassification(toolId));
  }
});

test("Android argument validation: required parameters, exact names, types and numeric bounds are enforced", () => {
  assert.equal(validateAndroidToolArguments("app.search", { query: "  " }).valid, false);
  assert.equal(validateAndroidToolArguments("app.search", { query: "mortgage", limit: 51 }).valid, false);
  assert.equal(validateAndroidToolArguments("app.search", { query: "mortgage", unexpected: true }).valid, false);
  assert.equal(validateAndroidToolArguments("plan.delete", { planId: 7 }).valid, true);
  assert.equal(validateAndroidToolArguments("plan.delete", { planId: 0 }).valid, false);
  assert.equal(validateAndroidToolArguments("plan.toggle_task", { taskId: 3, planId: 7, completed: "true" }).valid, false);
});

test("Android argument validation: static enums and dynamic device enums fail closed", () => {
  assert.equal(validateAndroidToolArguments("app.open_item", { itemType: "ACCOUNT", itemId: "1" }).valid, false);
  assert.equal(validateAndroidToolArguments("settings.set_theme", { themeMode: "BLUE" }).valid, false);
  const missingDeviceRoutes = validateAndroidToolArguments("app.navigate", { route: "home" }, {});
  assert.equal(missingDeviceRoutes.valid, false);
  assert.match(missingDeviceRoutes.errors.join(" "), /supportedRoutes/);
  assert.equal(validateAndroidToolArguments("app.navigate", { route: "home" }, { supportedRoutes: ["home", "settings"] }).valid, true);
  assert.equal(validateAndroidToolArguments("plan.create", { title: "Savings", type: "BUSINESS" }, { supportedPlanTypes: ["SAVINGS", "BUSINESS"] }).valid, true);
  assert.equal(validateAndroidToolArguments("plan.create", { title: "Savings", type: "INVALID" }, { supportedPlanTypes: ["SAVINGS", "BUSINESS"] }).valid, false);
  assert.equal(validateAndroidToolArguments("settings.set_currency", { currencyCode: "NGN" }, { supportedCurrencyCodes: ["NGN", "USD"] }).valid, true);
});

test("Android argument validation: calendar creation uses the shared 12-field Android contract", () => {
  const valid = validateAndroidToolArguments("calendar.create_event", {
    title: "Pay rent", startAtMillis: 1_800_000_000_000, reminderOffsetMinutes: 15,
  });
  assert.equal(valid.valid, true);
  assert.equal(validateAndroidToolArguments("calendar.create_event", { title: "Pay rent" }).valid, false);
  assert.equal(validateAndroidToolArguments("calendar.create_event", {
    title: "Pay rent", startAtMillis: 1_800_000_000_000, reminderOffsetMinutes: 10_081,
  }).valid, false);
});

test("Android argument validation: calculator-specific input rules are checked before device handoff", () => {
  const context = { availableCalculatorIds: ["COMPOUND", "TAX"], supportedTaxCountries: ["Nigeria", "Ghana"] };
  assert.equal(validateAndroidToolArguments("calc.run", {
    calculatorId: "COMPOUND", inputs: { principal: 1000, years: 10 },
  }, context).valid, true);
  const invalidCompound = validateAndroidToolArguments("calc.run", {
    calculatorId: "COMPOUND", inputs: { principal: 1000, years: 0 },
  }, context);
  assert.equal(invalidCompound.valid, false);
  assert.match(invalidCompound.errors.join(" "), /years/);
  assert.equal(validateAndroidToolArguments("calc.run", {
    calculatorId: "TAX", inputs: { grossIncome: 100000, country: "Nigeria" },
  }, context).valid, true);
  assert.equal(validateAndroidToolArguments("calc.run", {
    calculatorId: "TAX", inputs: { grossIncome: 100000, country: "NG" },
  }, { ...context, supportedTaxCountries: [], supportedTaxCountryCodes: ["NG", "GH"] }).valid, true);
  assert.equal(validateAndroidToolArguments("calc.run", {
    calculatorId: "TAX", inputs: { grossIncome: 100000, country: "Nigeria" },
  }, { availableCalculatorIds: ["TAX"] }).valid, false);
});


test("on-demand skill search returns at most three metadata-only results", () => {
  const results = searchAgentSkills("calculator workflow", 3);
  assert.ok(results.length > 0 && results.length <= 3);
  assert.ok(results.some((skill) => skill.id === "calculator-workflows"));
  for (const skill of results) {
    assert.ok(!("instructions" in skill));
    assert.ok(!("allowedTools" in skill));
  }
});

test("on-demand skill load checks device tools and context before returning one skill", () => {
  const missing = getAgentSkillAvailability({
    skillId: "calculator-workflows", availableToolIds: ["calc.run"], availableContextIds: [],
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingTools.length > 0);
  assert.ok(missing.missingContext.includes("availableCalculatorIds"));

  const result = executeAgentSkillToolCall({
    call: { callId: "load_1", name: "agent_skill_load", arguments: { skill_id: "calculator-workflows" } },
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.equal(result.ok, true);
  assert.equal((result.skill as Record<string, unknown>).id, "calculator-workflows");
});

test("skill tools are strict and their parser ignores Android function calls", () => {
  const declarations = getAgentSkillToolDeclarations();
  assert.deepEqual(declarations.map((item) => item.name), ["agent_skill_search", "agent_skill_load"]);
  for (const declaration of declarations) {
    assert.equal(declaration.strict, true);
    assert.equal((declaration.parameters as Record<string, unknown>).additionalProperties, false);
  }
  const calls = parseAgentSkillToolCalls({ output: [
    { type: "function_call", name: "agent_skill_search", call_id: "search_1", arguments: JSON.stringify({ query: "tax calculator" }) },
    { type: "function_call", name: "run_android_action", call_id: "android_1", arguments: "{}" },
  ] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.name, "agent_skill_search");
});

test("on-demand skill activation expands only its tool and renderer allowlists", () => {
  const plan = createAgentRoutePlan({
    route: "chat",
    message: "Please calculate compound interest and save the result",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save", "plan.delete"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const skill = AGENT_SKILL_PACKAGES.find((item) => item.id === "calculator-workflows");
  assert.ok(skill);
  const expanded = activateAgentSkillInRoutePlan(plan, skill!);
  assert.ok(expanded.skillIds.includes("calculator-workflows"));
  assert.ok(expanded.toolIds.includes("calc.run"));
  assert.ok(expanded.toolIds.includes("calc.save"));
  assert.ok(!expanded.toolIds.includes("plan.delete"));
  assert.ok(expanded.allowedBlockTypes.includes("interactive_calculator"));
  const schema = createRouteResponseSchema(
    AGENT_STRUCTURED_RESPONSE_SCHEMA as Record<string, any>, "chat", expanded.allowedBlockTypes,
  );
  const types = schema.properties.blocks.items.anyOf.flatMap((variant: any) => variant.properties.type.enum);
  assert.ok(types.includes("interactive_calculator"));
  assert.ok(!types.includes("website"));
});

test("on-demand skill activation does not elevate write tools absent from the original intent", () => {
  const plan = createAgentRoutePlan({
    route: "chat",
    message: "Explain how compound interest works",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  const skill = AGENT_SKILL_PACKAGES.find((item) => item.id === "calculator-workflows");
  assert.ok(skill);
  const expanded = activateAgentSkillInRoutePlan(plan, skill!);
  assert.ok(expanded.toolIds.includes("calc.run"));
  assert.ok(!expanded.toolIds.includes("calc.save"));
});

test("native content skill gates secondary Android card families behind explicit discovery", () => {
  const plan = createAgentRoutePlan({
    route: "chat",
    message: "Write an email and include a recipe card",
    availableToolIds: [],
  });
  assert.deepEqual(plan.skillIds, []);
  for (const type of ["draft", "recipe", "map", "images", "sports", "election", "connector", "action_buttons"]) {
    assert.ok(!plan.allowedBlockTypes.includes(type), `native skill block ${type} must stay locked before discovery`);
  }
  const skill = AGENT_SKILL_PACKAGES.find((item) => item.id === "native-content");
  assert.ok(skill);
  const expanded = activateAgentSkillInRoutePlan(plan, skill!);
  for (const type of ["draft", "recipe", "map", "images", "sports", "election", "connector", "action_buttons"]) {
    assert.ok(expanded.allowedBlockTypes.includes(type), `loaded skill omitted ${type}`);
  }
  assert.deepEqual(expanded.toolIds, []);
});


test("route inference does not misclassify a default-currency profile fact as a calculation", () => {
  assert.equal(inferAgentRoute({ message: "I am based in Nigeria and I use NGN as my default currency." }).route, "chat");
  assert.equal(inferAgentRoute({ message: "what is 6 dollars in naira" }).route, "calc");
  assert.equal(inferAgentRoute({ message: "set my default currency to NGN" }).route, "app");
});
