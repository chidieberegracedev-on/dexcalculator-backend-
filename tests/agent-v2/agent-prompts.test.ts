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
  const guideStart = instructions.indexOf("HOW TO COMMUNICATE");

  assert.ok(instructions.startsWith(
    "You are DexCalc, a warm and capable assistant inside a financial calculator and planning app. Help with anything the user asks, not only finance.\n\nHOW YOU SOUND",
  ));
  assert.ok(coreEnd >= 0);
  assert.ok(guideStart > coreEnd);
  assert.match(instructions, /The full conversational answer belongs in your paragraph blocks\./);
  assert.match(instructions, /summaryText is a one-line plain fallback for notifications and previews/);
  assert.match(instructions, /Use Android tools only through run_android_action/);
  assert.match(instructions, /The backend creates approval cards/);
  assert.match(instructions, /communication skills .* are already active/);
  assert.match(instructions, /There is no limit on how many skills one answer can use/);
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

test("continuation guidance is limited to chat, calc and plan, and canned style examples are gone", () => {
  for (const route of ["chat", "calc", "plan"] as const) {
    const instructions = buildAgentV2Instructions(routePlan(route));
    assert.doesNotMatch(instructions, /STYLE EXAMPLES/);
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

  assert.equal(chat.maxOutputTokens, 6000);
  assert.equal(calc.maxOutputTokens, 15000);
  assert.equal(plan.maxOutputTokens, 7000);
  assert.equal(chat.modelTier, "fast");
  assert.equal(calc.modelTier, "fast");
  assert.equal(plan.modelTier, "main");
  assert.equal(chat.reasoningEffort, "low");
  assert.equal(calc.reasoningEffort, "low");
  assert.equal(plan.reasoningEffort, "medium");
});


test("the communication guide explains what each form is good for instead of prohibiting forms", () => {
  const instructions = buildAgentV2Instructions(routePlan("chat"));
  for (const form of [/Prose/, /A table puts two things side by side/, /Code blocks/, /Copy cards/, /SVG illustration/, /HTML card/, /Real pictures/, /Charts show/, /Sources and citations/]) {
    assert.match(instructions, form);
  }
  assert.match(instructions, /Start from the reader, never from a template/);
  assert.doesNotMatch(instructions, /TABLES ARE RARE/);
  assert.doesNotMatch(instructions, /Only when the request clearly needs one/);
  assert.doesNotMatch(instructions, /Do not search for ordinary conversation/);
});
