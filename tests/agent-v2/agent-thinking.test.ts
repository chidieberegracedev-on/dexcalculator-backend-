import test from "node:test";
import assert from "node:assert/strict";
import { describeEventDetail } from "../../src/server/agent-thinking.js";

test("route decisions are explained in plain language with the skills that were switched on", () => {
  const detail = describeEventDetail("route_selected", { route: "chat", skills: ["native-content"] })!;
  assert.match(detail, /answer directly/);
  assert.match(detail, /Native Content/);
  assert.match(describeEventDetail("route_selected", { route: "build", skills: [] })!, /plan first/);
});

test("build and tool steps describe what is really happening", () => {
  assert.equal(describeEventDetail("build_file_started", { fileName: "index.html" }), "Writing index.html.");
  assert.match(describeEventDetail("server_tool_started", { toolName: "agent_skill_load" })!, /Loading the instructions/);
  assert.match(describeEventDetail("block.completed", { blockType: "copy_card" })!, /copy card/);
});

test("an explicit detail wins and unknown steps get none", () => {
  assert.equal(describeEventDetail("planning", { detail: "Custom" }), "Custom");
  assert.match(describeEventDetail("planning", { label: "Planning your request" })!, /Reading your message/);
  assert.equal(describeEventDetail("planning", { route: "chat" }), null);
});
