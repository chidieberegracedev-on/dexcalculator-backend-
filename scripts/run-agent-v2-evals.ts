import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inferPhase0Route, getPhase0OutputTokenLimit } from "../src/server/agent-v2.js";

interface EvalCase {
  id: string;
  message?: string;
  hasAttachments?: boolean;
  expectedRoute: string;
}

const path = resolve(process.cwd(), "evals/phase0.json");
const cases = JSON.parse(readFileSync(path, "utf8")) as EvalCase[];
assert.ok(cases.length >= 12, "Phase 0 eval suite must contain at least 12 cases");

const results = cases.map((item) => {
  const route = inferPhase0Route({
    message: item.message,
    hasAttachments: item.hasAttachments,
  });
  assert.equal(route, item.expectedRoute, `route mismatch for eval ${item.id}`);
  return { id: item.id, route, outputBudget: getPhase0OutputTokenLimit({
    message: item.message,
    hasAttachments: item.hasAttachments,
  }) };
});

process.stdout.write(`Phase 0 evals passed: ${results.length} cases\\n`);
