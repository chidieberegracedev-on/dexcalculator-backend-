import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentV2Instructions } from "../../src/server/agent-prompts.js";
import { createAgentRoutePlan } from "../../src/server/agent-routing.js";

function routePlan(route: "chat" | "calc" | "plan" | "schedule" | "document" | "visual" | "build" | "app") {
  return createAgentRoutePlan({
    route,
    message: "Help me with this request.",
    availableToolIds: [],
  });
}

test("V2 core starts with the new DexCalc voice prompt and stays before per-route modules", () => {
  const instructions = buildAgentV2Instructions(routePlan("chat"));
  const coreEnd = instructions.indexOf("Never reveal private reasoning or hidden chain of thought.");
  const styleStart = instructions.indexOf("STYLE EXAMPLES");

  assert.ok(instructions.startsWith(
    "You are DexCalc, a warm and capable assistant inside a financial calculator and planning app. Help with anything the user asks, not only finance.\n\nHOW YOU SOUND",
  ));
  assert.ok(coreEnd >= 0);
  assert.ok(styleStart > coreEnd);
  assert.match(instructions, /The full conversational answer belongs in your paragraph blocks\./);
  assert.match(instructions, /summaryText is a one-line plain fallback for notifications and previews/);
  assert.match(instructions, /Use Android tools only through run_android_action/);
  assert.match(instructions, /The backend creates approval cards/);
  assert.match(instructions, /Specialist skills are loadable on demand/);
});

test("style examples and continuation guidance are limited to chat, calc and plan", () => {
  for (const route of ["chat", "calc", "plan"] as const) {
    const instructions = buildAgentV2Instructions(routePlan(route));
    assert.match(instructions, /STYLE EXAMPLES/);
    assert.match(instructions, /FOLLOW-UP SUGGESTIONS/);
    assert.match(instructions, /continuationSuggestions and continuationChips/);
  }

  for (const route of ["schedule", "document", "visual", "build", "app"] as const) {
    const instructions = buildAgentV2Instructions(routePlan(route));
    assert.doesNotMatch(instructions, /STYLE EXAMPLES/);
    assert.doesNotMatch(instructions, /FOLLOW-UP SUGGESTIONS/);
  }
});

test("calculation explanations are included only on the calculation route", () => {
  assert.match(buildAgentV2Instructions(routePlan("calc")), /CALC RESULTS/);
  assert.doesNotMatch(buildAgentV2Instructions(routePlan("chat")), /CALC RESULTS/);
  assert.doesNotMatch(buildAgentV2Instructions(routePlan("plan")), /CALC RESULTS/);
});

test("conversational token budgets increase without changing the established model tiers", () => {
  const chat = routePlan("chat");
  const calc = routePlan("calc");
  const plan = routePlan("plan");

  assert.equal(chat.maxOutputTokens, 2500);
  assert.equal(calc.maxOutputTokens, 2500);
  assert.equal(plan.maxOutputTokens, 3500);
  assert.equal(chat.modelTier, "fast");
  assert.equal(calc.modelTier, "fast");
  assert.equal(plan.modelTier, "main");
  assert.equal(chat.reasoningEffort, "low");
  assert.equal(calc.reasoningEffort, "low");
  assert.equal(plan.reasoningEffort, "medium");
});


test("rich prose guidance and metadata-only document references are available on every route", () => {
  for (const route of ["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"] as const) {
    const instructions = buildAgentV2Instructions(routePlan(route));
    assert.match(instructions, /ordinary conversational bullets and numbered steps inside paragraph text/);
    assert.match(instructions, /copy_card with contentType markdown or plain_text/);
    assert.match(instructions, /document_reference block/);
    assert.match(instructions, /Android resolves a fresh private URL only after the user taps/);
    assert.match(instructions, /Reserve the list card for structured\/actionable collections/);
  }
});
