import test from "node:test";
import assert from "node:assert/strict";
import { AGENT_SKILL_PACKAGES } from "../../src/server/agent-skills.generated.js";
import {
  buildActiveSkillInstructions,
  collectAvailableSkillContextIds,
  getAgentSkillRegistry,
} from "../../src/server/agent-skill-manager.js";
import { createAgentRoutePlan } from "../../src/server/agent-routing.js";
import { buildAgentV2Instructions } from "../../src/server/agent-prompts.js";
import { ANDROID_TOOL_IDS } from "../../src/server/agent-tool-catalog.js";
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

test("skill packages: seven versioned packages have unique IDs and bounded prompt budgets", () => {
  assert.equal(AGENT_SKILL_PACKAGES.length, 7);
  const ids = AGENT_SKILL_PACKAGES.map((skill) => skill.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const skill of AGENT_SKILL_PACKAGES) {
    assert.ok(skill.version.length > 0, skill.id);
    assert.ok(skill.instructions.length > 0, skill.id);
    assert.ok(skill.tokenBudget >= 100 && skill.tokenBudget <= 1500, skill.id);
  }
});

test("skill activation: calculator workflow requires registered calculator context and exact required tools", () => {
  const missingContext = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
  });
  assert.deepEqual(missingContext.skillIds, []);
  assert.deepEqual(missingContext.toolIds, []);

  const active = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run", "calc.save"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.deepEqual(active.skillIds, ["calculator-workflows"]);
  assert.deepEqual(active.toolIds, ["calc.list", "calc.get_schema", "calc.run"]);
  assert.equal(active.skillVersions?.["calculator-workflows"], "0.3.0");
  assert.match(active.skillActivationReasons?.["calculator-workflows"] ?? "", /route:calc/);
});

test("skill allowlists: a selected route cannot expose tools outside its active skill", () => {
  const plan = createAgentRoutePlan({
    route: "app",
    message: "Open the tax calculator",
    availableToolIds: ["app.get_capabilities", "app.open_calculator", "plan.delete", "saved.delete"],
    availableContextIds: ["availableToolIds"],
  });
  assert.deepEqual(plan.skillIds, ["app-control"]);
  assert.ok(plan.toolIds.includes("app.open_calculator"));
  assert.ok(!plan.toolIds.includes("plan.delete"));
  assert.ok(!plan.toolIds.includes("saved.delete"));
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
  assert.ok(!ordinary.toolIds.includes("calc.save"));
  assert.ok(explicit.toolIds.includes("calc.save"));
});

test("skill activation: route and required context control document analysis", () => {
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
  assert.deepEqual(withAttachment.skillIds, ["document-analysis"]);
});

test("skill activation: planning and scheduling require their baseline tools and context", () => {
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
  assert.deepEqual(plan.skillIds, ["financial-planning"]);
  assert.ok(plan.toolIds.includes("plan.create"));
  assert.deepEqual(schedule.skillIds, ["plans-and-scheduling"]);
  assert.ok(schedule.toolIds.includes("calendar.create_reminder"));
});

test("skill response blocks: active skill allowlist is intersected with its route schema", () => {
  const plan = createAgentRoutePlan({
    route: "calc",
    message: "Calculate compound interest",
    availableToolIds: ["calc.list", "calc.get_schema", "calc.run"],
    availableContextIds: ["availableCalculatorIds"],
  });
  assert.ok(plan.allowedBlockTypes.includes("interactive_calculator"));
  assert.ok(plan.allowedBlockTypes.includes("calculation_card"));
  assert.ok(plan.allowedBlockTypes.includes("heading"));
  assert.ok(plan.allowedBlockTypes.includes("partial_result"));
  assert.ok(plan.allowedBlockTypes.includes("error_card"));
  assert.ok(!plan.allowedBlockTypes.includes("copy_card"));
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
  const prompt = buildAgentV2Instructions(plan);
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
