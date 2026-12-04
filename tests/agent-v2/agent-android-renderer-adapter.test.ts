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
    const actualWire = normalizeAndroidRendererResponse(canonical);
    const firstDifference = (actual: any, expected: any, path = "$"): { path: string; actual: unknown; expected: unknown } | null => {
      if (Object.is(actual, expected)) return null;
      if (Array.isArray(actual) && Array.isArray(expected)) {
        if (actual.length !== expected.length) return { path: path + ".length", actual: actual.length, expected: expected.length };
        for (let index = 0; index < actual.length; index += 1) {
          const difference = firstDifference(actual[index], expected[index], `${path}[${index}]`);
          if (difference) return difference;
        }
        return null;
      }
      if (actual && expected && typeof actual === "object" && typeof expected === "object") {
        const keys = [...new Set([...Object.keys(actual), ...Object.keys(expected)])].sort();
        for (const key of keys) {
          if (!(key in actual) || !(key in expected)) return { path: `${path}.${key}`, actual: actual[key], expected: expected[key] };
          const difference = firstDifference(actual[key], expected[key], `${path}.${key}`);
          if (difference) return difference;
        }
        return null;
      }
      return { path, actual, expected };
    };
    const difference = firstDifference(actualWire, expectedWire);
    assert.deepEqual(actualWire, expectedWire,
      difference ? `adapter output differs for ${type} at ${difference.path}: actual=${JSON.stringify(difference.actual)} expected=${JSON.stringify(difference.expected)}` : `adapter output differs for ${type}.wire.json`,
    );
  }
});


test("TAX interactive calculator requires a fixed country and otherwise stays in prose", () => {
  const response = normalizeAndroidRendererResponse({
    version: "1.0",
    summaryText: "Choose a tax jurisdiction first.",
    blocks: [
      { id: "p-tax", type: "paragraph", text: "Choose a tax jurisdiction first." },
      { id: "tax-widget", type: "interactive_calculator", calculator: {
        calculatorId: "TAX", calculatorTitle: "Tax", description: "Tax preview", currencyCode: "NGN",
        inputs: [{ id: "grossIncome", label: "Gross income", control: "number", value: 100000, min: 1, max: 10000000, step: 1000, precision: 0 }],
        result: { id: "netIncome", label: "Net income", unit: null, valuePrefix: "₦", valueSuffix: null, precision: 0 },
        fixedInputs: [],
      } },
    ],
  });
  const blocks = response.blocks as Array<Record<string, unknown>>;
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]?.type, "paragraph");
});

test("an inline base64 download keeps its base64 encoding for the Android client", () => {
  const wire: any = normalizeAndroidRendererResponse({
    summaryText: "Done",
    blocks: [{
      id: "d1", type: "download", title: "Report", fileName: "report.pdf", contentType: "application/pdf",
      mimeType: "application/pdf", format: "pdf", sourceFormat: "markdown",
      content: "JVBERi0xLjQK", encoding: "base64", artifactId: null,
    }],
  } as never);
  const download = wire.blocks[0].download;
  assert.equal(download.encoding, "base64");
  assert.equal(download.content, "JVBERi0xLjQK");
});

test("an artifact-backed download never ships inline content", () => {
  const wire: any = normalizeAndroidRendererResponse({
    summaryText: "Done",
    blocks: [{
      id: "d2", type: "download", title: "Report", fileName: "report.pdf", mimeType: "application/pdf",
      format: "pdf", content: "ignored", encoding: "base64", artifactId: "art-1",
      downloadUrl: "https://example.test/x",
    }],
  } as never);
  assert.equal(wire.blocks[0].download.content, null);
  assert.equal(wire.blocks[0].download.encoding, "utf8");
});
