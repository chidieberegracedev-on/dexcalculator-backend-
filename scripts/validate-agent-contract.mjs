import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(resolve(root, "docs/DEXCALC_AGENT_RESPONSE_V1.schema.json"), "utf8"));

function matches(candidate, value) {
  if (candidate.anyOf) {\n    const matched = candidate.anyOf.some((part) => {
    try { validate(part, value, "$candidate"); return true; } catch { return false; }
  });
  if (candidate.enum && !candidate.enum.includes(value)) throw new Error("enum mismatch");
  if (candidate.type === "null") {
    if (value !== null) throw new Error("expected null");
    return;
  }
  if (candidate.type === "string" && typeof value !== "string") throw new Error("expected string");
  if (candidate.type === "integer" && !Number.isInteger(value)) throw new Error("expected integer");
  if (candidate.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error("expected finite number");
  if (candidate.type === "boolean" && typeof value !== "boolean") throw new Error("expected boolean");
  if (candidate.type === "array") {
    if (!Array.isArray(value)) throw new Error("expected array");
    value.forEach((item, index) => validate(candidate.items, item, `[${index}]`));
  }
  if (candidate.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("expected object");
    const properties = candidate.properties ?? {};
    const keys = Object.keys(properties);
    const required = candidate.required ?? [];
    assert.equal(candidate.additionalProperties, false, "all objects must reject undeclared fields");
    assert.deepEqual([...required].sort(), [...keys].sort(), "strict objects must require every declared field");
    for (const key of required) {
      if (!(key in value)) throw new Error(`missing required field ${key}`);
    }
    for (const key of Object.keys(value)) {
      if (!(key in properties)) throw new Error(`unexpected field ${key}`);
    }
    for (const [key, child] of Object.entries(properties)) validate(child, value[key], `.${key}`);
  }
}

function validate(candidate, value, path) {
  try { matches(candidate, value); }
  catch (error) { throw new Error(`${path}: ${error instanceof Error ? error.message : String(error)}`); }
}

const blockVariants = schema.properties.blocks.items.anyOf;
const blockType = (name) => blockVariants.find((variant) => variant.properties.type.enum[0] === name);
for (const name of ["website_preview", "file_artifact"]) {
  assert.ok(blockType(name), `missing schema block ${name}`);
}
assert.deepEqual(schema.properties.version.enum, ["1.0"]);

const base = { title: null, fallbackText: null };
const envelope = (blocks) => ({
  version: "1.0",
  schemaVersion: "1.0",
  mode: "answer",
  title: null,
  summaryText: "Artifact ready.",
  blocks,
  continuationSuggestions: [],
  continuationChips: [],
  isPartial: false,
  partialReason: null,
});

const website = {
  id: "website-block-1",
  type: "website_preview",
  ...base,
  website: {
    title: "Northstar Advisory",
    description: "A generated business website.",
    entryFile: "index.html",
    files: [{ path: "index.html", contentType: "text/html", content: "<!doctype html><html><body><h1>Northstar</h1></body></html>" }],
    artifactId: null,
    fileCount: 0,
    previewUrl: null,
    downloadUrl: null,
    downloadExpiresInSeconds: 0,
  },
};
const file = {
  id: "file-block-1",
  type: "file_artifact",
  ...base,
  file: {
    title: "Business brief",
    description: "Markdown brief.",
    fileName: "business-brief.md",
    contentType: "text/markdown",
    content: "# Business brief",
    artifactId: null,
    downloadUrl: null,
    byteSize: 0,
    downloadExpiresInSeconds: 0,
  },
};
validate(schema, envelope([website, file]), "$");

const materializedWebsite = structuredClone(website);
materializedWebsite.website.files = [];
materializedWebsite.website.artifactId = "e93c1c2f-6f2e-4ce1-a12d-04c2a5c6b145";
materializedWebsite.website.fileCount = 1;
materializedWebsite.website.previewUrl = "https://dexcalculator-backend.vercel.app/api/v1/agent/artifacts/preview?artifactId=e93c1c2f-6f2e-4ce1-a12d-04c2a5c6b145&token=short-lived";
materializedWebsite.website.downloadUrl = "https://storage.example/signed.zip";
materializedWebsite.website.downloadExpiresInSeconds = 3600;
const materializedFile = structuredClone(file);
materializedFile.file.content = "";
materializedFile.file.artifactId = "a6e3c39b-5d2e-4d4e-a6e9-6f880ef781d0";
materializedFile.file.downloadUrl = "https://storage.example/signed.md";
materializedFile.file.byteSize = 256;
materializedFile.file.downloadExpiresInSeconds = 3600;
validate(schema, envelope([materializedWebsite, materializedFile]), "$materialized");

console.log("Agent response contract validation passed: website_preview and file_artifact input/materialized payloads.");
