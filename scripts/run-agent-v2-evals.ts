import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inferPhase0Route, getPhase0OutputTokenLimit } from "../src/server/agent-v2.js";
import { inferAgentRoute, createAgentRoutePlan, activateAgentSkillInRoutePlan } from "../src/server/agent-routing.js";
import { getAgentSkillAvailability, getAgentSkillPackage } from "../src/server/agent-skill-manager.js";

interface EvalCase {
  id: string;
  message?: string;
  hasAttachments?: boolean;
  expectedRoute: string;
  availableToolIds?: string[];
  availableContextIds?: string[];
  expectedSkills?: string[];
}

function activateExpectedSkills(
  plan: ReturnType<typeof createAgentRoutePlan>,
  item: EvalCase,
): ReturnType<typeof createAgentRoutePlan> {
  const tools = item.availableToolIds ?? [];
  const context = item.availableContextIds ?? [];
  let active = plan;
  for (const skillId of item.expectedSkills ?? []) {
    const availability = getAgentSkillAvailability({
      skillId,
      availableToolIds: tools,
      availableContextIds: context,
    });
    assert.equal(availability.ready, true, `Skill prerequisites unavailable: ${item.id}/${skillId}`);
    const skill = getAgentSkillPackage(skillId);
    assert.ok(skill, `Skill package missing: ${item.id}/${skillId}`);
    active = activateAgentSkillInRoutePlan(active, skill);
  }
  assert.deepEqual(active.skillIds, item.expectedSkills ?? [], `Explicit skill activation mismatch: ${item.id}`);
  return active;
}

const phase0 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase0.json"), "utf8")) as EvalCase[];
assert.ok(phase0.length >= 12, "Phase 0 eval suite must contain at least 12 cases");
for (const item of phase0) {
  assert.equal(inferPhase0Route({
    message: item.message,
    hasAttachments: item.hasAttachments,
  }), item.expectedRoute, `Phase 0 route mismatch: ${item.id}`);
  assert.ok(getPhase0OutputTokenLimit({
    message: item.message,
    hasAttachments: item.hasAttachments,
  }) > 0);
}

const phase1 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase1.json"), "utf8")) as EvalCase[];
assert.ok(phase1.length >= 24, "Phase 1 eval suite must contain at least 24 cases");
for (const item of phase1) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Phase 1 route mismatch: ${item.id}`);
  const plan = createAgentRoutePlan({
    route: inferred.route, message: item.message, availableToolIds: [], confidence: inferred.confidence,
  });
  assert.ok(plan.allowedBlockTypes.includes("partial_result"));
  assert.ok(plan.allowedBlockTypes.includes("error_card"));
}

const phase2 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase2.json"), "utf8")) as EvalCase[];
assert.ok(phase2.length >= 10, "Phase 2 eval suite must contain at least 10 cases");
for (const item of phase2) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Phase 2 route mismatch: ${item.id}`);
}

const phase3 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase3.json"), "utf8")) as EvalCase[];
assert.ok(phase3.length >= 10, "Phase 3 attachment eval suite must contain at least 10 cases");
for (const item of phase3) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Phase 3 attachment route mismatch: ${item.id}`);
}

const phase4 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase4.json"), "utf8")) as EvalCase[];
assert.ok(phase4.length >= 10, "Phase 4 memory eval suite must contain at least 10 cases");
for (const item of phase4) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Phase 4 memory route mismatch: ${item.id}`);
}

const phase5 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase5.json"), "utf8")) as EvalCase[];
assert.ok(phase5.length >= 10, "Phase 5 skill eval suite must contain at least 10 cases");
for (const item of phase5) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Phase 5 route mismatch: ${item.id}`);
  const plan = createAgentRoutePlan({
    route: inferred.route,
    message: item.message,
    availableToolIds: item.availableToolIds ?? [],
    availableContextIds: item.availableContextIds ?? [],
    confidence: inferred.confidence,
  });
  assert.deepEqual(plan.skillIds, [], `Phase 5 initial route must not preload specialist skills: ${item.id}`);
  const activePlan = activateExpectedSkills(plan, item);
  assert.ok(activePlan.toolIds.every((toolId) => (item.availableToolIds ?? []).includes(toolId)), `Phase 5 exposed unavailable tool: ${item.id}`);
}

const phase6 = JSON.parse(readFileSync(resolve(process.cwd(), "evals/phase6.json"), "utf8")) as EvalCase[];
assert.ok(phase6.length >= 12, "Phase 6 build eval suite must contain at least 12 cases");
for (const item of phase6) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Phase 6 route mismatch: ${item.id}`);
  const plan = createAgentRoutePlan({
    route: inferred.route,
    message: item.message,
    availableToolIds: item.availableToolIds ?? [],
    availableContextIds: item.availableContextIds ?? [],
    confidence: inferred.confidence,
  });
  assert.deepEqual(plan.skillIds, [], `Phase 6 initial route must not preload specialist skills: ${item.id}`);
  const activePlan = activateExpectedSkills(plan, item);
  assert.ok(activePlan.allowedBlockTypes.includes("partial_result"));
  assert.ok(activePlan.allowedBlockTypes.includes("error_card"));
}
const rendering = JSON.parse(readFileSync(resolve(process.cwd(), "evals/rendering.json"), "utf8")) as Array<EvalCase & {
  expectedSkills: string[];
  expectedBlockTypes: string[];
  forbiddenOutputBlockTypes?: string[];
}>;
assert.equal(rendering.length, 14, "Rendering acceptance manifest must contain all 14 prompts");
for (const item of rendering) {
  const inferred = inferAgentRoute({ message: item.message, hasAttachments: item.hasAttachments });
  assert.equal(inferred.route, item.expectedRoute, `Rendering route mismatch: ${item.id}`);
  const plan = createAgentRoutePlan({
    route: inferred.route, message: item.message,
    availableToolIds: item.availableToolIds ?? [],
    availableContextIds: item.availableContextIds ?? [],
    confidence: inferred.confidence,
  });
  assert.deepEqual(plan.skillIds, [], `Rendering initial route must not preload specialist skills: ${item.id}`);
  const activePlan = activateExpectedSkills(plan, item);
  for (const blockType of item.expectedBlockTypes) assert.ok(activePlan.allowedBlockTypes.includes(blockType), `Block unavailable after explicit skill activation: ${item.id}/${blockType}`);
  // forbiddenOutputBlockTypes are checked against real model output, not route schema availability.
}
process.stdout.write("Rendering route/skill preflight passed: 14 cases.\\n");
process.stdout.write(`Agent V2 evals passed: Phase 0 ${phase0.length}; Phase 1 ${phase1.length}; Phase 2 ${phase2.length}; Phase 3 ${phase3.length}; Phase 4 ${phase4.length}; Phase 5 ${phase5.length}; Phase 6 ${phase6.length}\\n`);
