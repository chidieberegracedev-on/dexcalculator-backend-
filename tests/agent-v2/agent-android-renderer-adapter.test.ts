import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";
import { normalizeAndroidRendererResponse } from "../../src/server/agent-android-renderer-adapter.js";

const fixtureDir = resolve(process.cwd(), "tests/fixtures/agent-ui");

test("each strict response block type has one canonical/wire fixture and the adapter matches it", () => {
  const canonicalFiles = readdirSync(fixtureDir).filter((name) => name.endsWith(".canonical.json")).sort();
  const expectedTypes = AGENT_STRUCTURED_RESPONSE_SCHEMA.properties.blocks.items.anyOf
    .map((variant) => variant.properties.type.enum[0]).sort();
  assert.deepEqual(canonicalFiles.map((name) => name.replace(".canonical.json", "")), expectedTypes);

  for (const file of canonicalFiles) {
    const type = file.replace(".canonical.json", "");
    const canonical = JSON.parse(readFileSync(resolve(fixtureDir, file), "utf8"));
    const wireFile = resolve(fixtureDir, `${type}.wire.json`);
    const expectedWire = JSON.parse(readFileSync(wireFile, "utf8"));
    assert.deepEqual(
      normalizeAndroidRendererResponse(canonical),
      expectedWire,
      `adapter output differs from ${type}.wire.json`,
    );
  }
});
