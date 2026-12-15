import test from "node:test";
import assert from "node:assert/strict";
import {
  executeAgentSkillToolCall,
  validateAgentSkillLoadLimit,
  type AgentKnowledgeSkill,
} from "../../src/server/agent-skill-tools.js";

const pdfDesign: AgentKnowledgeSkill = {
  id: "pdf-design",
  kind: "knowledge",
  name: "PDF Design",
  description: "Guidance for clear PDF guides and reports.",
  version: "0.1.0",
  triggers: ["pdf", "guide", "report", "ebook"],
  tokenBudget: 500,
  instructions: "Use a clear title hierarchy, concise sections, meaningful examples and readable tables.",
};

test("knowledge skill search returns metadata only and identifies its knowledge kind", () => {
  const result = executeAgentSkillToolCall({
    call: {
      callId: "search-1",
      name: "agent_skill_search",
      arguments: { query: "pdf guide" },
    },
    availableToolIds: [],
    availableContextIds: [],
    knowledgeSkills: [pdfDesign],
  });
  assert.equal(result.ok, true);
  const matches = result.results as Array<Record<string, unknown>>;
  const match = matches.find((item) => item.id === "pdf-design");
  assert.ok(match);
  assert.equal(match.kind, "knowledge");
  assert.equal("instructions" in match, false);
  assert.deepEqual(match.allowedBlocks, []);
  assert.deepEqual(match.requiresTools, []);
});

test("loading a knowledge skill returns instructions but no tools or blocks", () => {
  const result = executeAgentSkillToolCall({
    call: {
      callId: "load-1",
      name: "agent_skill_load",
      arguments: { skill_id: "pdf-design" },
    },
    availableToolIds: ["app.navigate", "calc.run"],
    availableContextIds: ["defaultCurrency"],
    knowledgeSkills: [pdfDesign],
  });
  assert.equal(result.ok, true);
  const skill = result.skill as Record<string, unknown>;
  assert.equal(skill.kind, "knowledge");
  assert.equal(skill.instructions, pdfDesign.instructions);
  assert.deepEqual(skill.allowedTools, []);
  assert.deepEqual(skill.allowedBlocks, []);
});

test("a run can load many skills: there is no practical limit below the catalogue size", () => {
  const many = Array.from({ length: 12 }, (_, i) => `skill-${i}`);
  assert.deepEqual(validateAgentSkillLoadLimit({
    skillId: "next", kind: "knowledge", loadedSkillIds: many, onDemandCapabilitySkillIds: [],
  }), { ok: true, duplicate: false });
  assert.deepEqual(validateAgentSkillLoadLimit({
    skillId: "second-capability", kind: "capability", loadedSkillIds: ["pdf-design", "artifact-builder"],
    onDemandCapabilitySkillIds: ["artifact-builder", "calculator-workflows"],
  }), { ok: true, duplicate: false }, "several capability skills may be loaded in one run");
});

test("only a runaway loop far above the catalogue size is stopped", () => {
  const absurd = Array.from({ length: 40 }, (_, i) => `skill-${i}`);
  assert.deepEqual(validateAgentSkillLoadLimit({
    skillId: "one-more", kind: "knowledge", loadedSkillIds: absurd, onDemandCapabilitySkillIds: [],
  }), { ok: false, code: "SKILL_LOAD_LIMIT_REACHED" });
});

test("reloading an active skill is idempotent and does not consume another slot", () => {
  const allowed = validateAgentSkillLoadLimit({
    skillId: "pdf-design",
    kind: "knowledge",
    loadedSkillIds: ["pdf-design"],
    onDemandCapabilitySkillIds: [],
  });
  assert.deepEqual(allowed, { ok: true, duplicate: true });
});
