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
    "You are DexCalc, a warm and capable assistant inside a financial calculator and planning app. Help with anything the user asks, not only finance.\n\nCITED PHRASES",
  ));
  assert.ok(instructions.indexOf("CITED PHRASES") < instructions.indexOf("HOW YOU SOUND"));
  assert.ok(coreEnd >= 0);
  assert.ok(styleStart > coreEnd);
  assert.match(instructions, /The full conversational answer belongs in your paragraph blocks\./);
  assert.match(instructions, /summaryText is a one-line plain fallback for notifications and previews/);
  assert.match(instructions, /link only the cited phrase \(3 to 8 words, never a whole sentence\)/);
  assert.match(instructions, /listed in this response citation block/);
  assert.match(instructions, /Use Android tools only through run_android_action/);
  assert.match(instructions, /The backend creates approval cards/);
  assert.match(instructions, /Specialist skills are loadable on demand/);
});

test("base communication guidance teaches readable Markdown without overusing structured cards", () => {
  const instructions = buildAgentV2Instructions(routePlan("chat"));

  assert.match(instructions, /Markdown inside the text field of a paragraph block/);
  assert.match(instructions, /Put a blank line between separate paragraphs and ideas/);
  assert.match(instructions, /ordinary Markdown bullets/);
  assert.match(instructions, /Do not emit a list card for an ordinary explanatory list/);
  assert.match(instructions, /Reserve list blocks for special structured collections/);
  assert.match(instructions, /Use copy_card only for a standalone or reusable text deliverable/);
  assert.match(instructions, /Set codeBlock\.language accurately/);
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

test("non-chat routes replace prose-first guidance with route-specific card guidance", () => {
  const visual = buildAgentV2Instructions(createAgentRoutePlan({ route: "visual", message: "Draw a flowchart", availableToolIds: [] }));
  assert.doesNotMatch(visual, /Reply naturally in prose by default/);
  assert.match(visual, /specialist purpose/);
  const chat = buildAgentV2Instructions(routePlan("chat"));
  assert.match(chat, /Reply naturally in prose by default/);
});

test("empty blocks are explicitly prohibited", () => {
  assert.match(buildAgentV2Instructions(routePlan("chat")), /Never emit a block with empty content/);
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
