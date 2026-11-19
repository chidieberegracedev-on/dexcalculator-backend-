import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(resolve(root, "docs/DEXCALC_AGENT_RESPONSE_V1.schema.json"), "utf8"));

function validate(candidate, value, path) {
  if (candidate.anyOf) {
    const matched = candidate.anyOf.some((part) => {
      try {
        validate(part, value, path);
        return true;
      } catch {
        return false;
      }
    });
    if (!matched) throw new Error(path + ": no anyOf branch matched");
    return;
  }
  if (candidate.enum && !candidate.enum.includes(value)) throw new Error(path + ": enum mismatch");
  if (candidate.type === "null") {
    if (value !== null) throw new Error(path + ": expected null");
    return;
  }
  if (candidate.type === "string" && typeof value !== "string") throw new Error(path + ": expected string");
  if (candidate.type === "integer" && !Number.isInteger(value)) throw new Error(path + ": expected integer");
  if (candidate.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error(path + ": expected finite number");
  if (candidate.type === "boolean" && typeof value !== "boolean") throw new Error(path + ": expected boolean");
  if (candidate.type === "array") {
    if (!Array.isArray(value)) throw new Error(path + ": expected array");
    value.forEach((item, index) => validate(candidate.items, item, path + "[" + index + "]"));
    return;
  }
  if (candidate.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(path + ": expected object");
    const properties = candidate.properties || {};
    const keys = Object.keys(properties);
    const required = candidate.required || [];
    assert.equal(candidate.additionalProperties, false, path + ": all objects must reject undeclared fields");
    assert.deepEqual([...required].sort(), [...keys].sort(), path + ": strict objects must require every declared field");
    for (const key of required) {
      if (!(key in value)) throw new Error(path + ": missing required field " + key);
    }
    for (const key of Object.keys(value)) {
      if (!(key in properties)) throw new Error(path + ": unexpected field " + key);
    }
    for (const [key, child] of Object.entries(properties)) validate(child, value[key], path + "." + key);
  }
}

const variants = schema.properties.blocks.items.anyOf;
const findBlock = (name) => variants.find((variant) => variant.properties.type.enum[0] === name);
for (const name of ["website_preview", "file_artifact"]) {
  assert.ok(findBlock(name), "missing schema block " + name);
}
assert.deepEqual(schema.properties.version.enum, ["1.0"]);

const base = { title: null, fallbackText: null };
const makeEnvelope = (blocks) => ({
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
validate(schema, makeEnvelope([website, file]), "$");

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
validate(schema, makeEnvelope([materializedWebsite, materializedFile]), "$materialized");

console.log("Agent response contract validation passed: website_preview and file_artifact input/materialized payloads.");
