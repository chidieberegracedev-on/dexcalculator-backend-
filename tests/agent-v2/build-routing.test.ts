import assert from "node:assert/strict";
import test from "node:test";
import { inferAgentRoute } from "../../src/server/agent-routing.js";

test("webpage and office file requests are build requests", () => {
  for (const message of [
    "i need a webpage",
    "create me a web page for my bio",
    "make a word document of my CV",
    "build me an excel file for expenses",
    "make a powerpoint about saving",
  ]) {
    assert.equal(inferAgentRoute({ message }).route, "build", message);
  }
});

test("a short follow-up after a build stays a build", () => {
  assert.equal(inferAgentRoute({ message: "make it a one page", previousRoute: "build" }).route, "build");
  assert.equal(inferAgentRoute({ message: "shorter please", previousRoute: "build" }).route, "build");
  assert.equal(inferAgentRoute({ message: "where is it", previousRoute: "build" }).route, "build");
});

test("ordinary chat stays chat", () => {
  assert.notEqual(inferAgentRoute({ message: "how do websites work?" }).route, "build");
  assert.notEqual(inferAgentRoute({ message: "thanks", previousRoute: "build" }).route, "build");
});
