import test from "node:test";
import assert from "node:assert/strict";
import { createPromptCacheKey } from "../../src/server/agent-prompt-cache.js";

test("prompt cache keys stay within OpenAI's 64-character limit", () => {
  const key = createPromptCacheKey("chat", Array.from({ length: 40 }, (_, i) => `specialist-skill-${i}-with-a-long-name`));
  assert.ok(key.length <= 64);
  assert.equal(key.length, 64);
});

test("prompt cache keys are stable regardless of skill order or duplicates", () => {
  assert.equal(
    createPromptCacheKey("chat", ["visual-output", "illustrations", "visual-output"]),
    createPromptCacheKey("chat", ["illustrations", "visual-output"]),
  );
});

test("prompt cache keys distinguish different routes and skill sets", () => {
  const baseline = createPromptCacheKey("chat", ["illustrations"]);
  assert.notEqual(baseline, createPromptCacheKey("calc", ["illustrations"]));
  assert.notEqual(baseline, createPromptCacheKey("chat", ["visual-output"]));
});
