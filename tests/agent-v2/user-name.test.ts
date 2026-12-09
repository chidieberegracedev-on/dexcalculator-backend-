import test from "node:test";
import assert from "node:assert/strict";
import { resolveUserCallName } from "../../src/server/agent-memory.js";

test("the AI uses the name the user chose, else the first name from sign-up", () => {
  assert.equal(resolveUserCallName({ preferred_name: "  Ebere ", display_name: "Chidi Ebere Grace" }), "Ebere");
  assert.equal(resolveUserCallName({ preferred_name: null, display_name: "Chidi Ebere Grace" }), "Chidi");
  assert.equal(resolveUserCallName({ preferred_name: "", display_name: "  Ada   Obi " }), "Ada");
});

test("emails and empty names are never used as a name", () => {
  assert.equal(resolveUserCallName({ preferred_name: null, display_name: "ada@example.com" }), null);
  assert.equal(resolveUserCallName({ preferred_name: null, display_name: "" }), null);
  assert.equal(resolveUserCallName(null), null);
});
