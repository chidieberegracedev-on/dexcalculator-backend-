import test from "node:test";
import assert from "node:assert/strict";
import { createAgentRoutePlan } from "../../src/server/agent-routing.js";
import {
  autoActivateRouteSkills, collectAvailableSkillContextIds, getAgentSkillPackage, searchAgentSkills,
} from "../../src/server/agent-skill-manager.js";

test("Money Coach is discoverable for personal money questions on every supported route", () => {
  const search = searchAgentSkills("my spending and my money score", 5, "chat");
  assert.ok(search.some((item) => item.id === "money-coach"));
  const skill = getAgentSkillPackage("money-coach");
  assert.ok(skill);
  assert.deepEqual(skill.routes, ["chat", "plan", "calc", "document", "visual"]);
  assert.deepEqual(skill.allowedTools, []);
});

test("Money Coach auto-activates on personal finance chat without granting Android tools", () => {
  const plan = createAgentRoutePlan({
    route: "chat", message: "Where is my money going? Review my spending.",
    availableToolIds: [], availableContextIds: [],
  });
  const next = autoActivateRouteSkills(plan, {
    message: "Where is my money going? Review my spending.",
    availableToolIds: [], availableContextIds: [],
  });
  assert.ok(next.skillIds.includes("money-coach"));
  assert.deepEqual(next.toolIds, []);
});


test("Money Coach is active even for ordinary questions inside the Money Manager screen", () => {
  const availableContextIds = collectAvailableSkillContextIds({
    clientContext: { currentRoute: "money_manager" },
  });
  assert.ok(availableContextIds.includes("moneyManager"));
  const plan = createAgentRoutePlan({
    route: "chat", message: "Hello",
    availableToolIds: [], availableContextIds,
  });
  const next = autoActivateRouteSkills(plan, {
    message: "Hello", availableToolIds: [], availableContextIds,
  });
  assert.ok(next.skillIds.includes("money-coach"));
  assert.deepEqual(next.toolIds, []);
});
