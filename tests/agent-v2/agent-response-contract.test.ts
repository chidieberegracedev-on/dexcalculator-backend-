import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";

type SchemaNode = {
  type?: string;
  enum?: string[];
  description?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
  anyOf?: SchemaNode[];
  items?: SchemaNode;
};

function assertStrictStructuredOutputSchema(node: SchemaNode, path = "$"): void {
  if (node.anyOf) {
    node.anyOf.forEach((branch, index) =>
      assertStrictStructuredOutputSchema(branch, `${path}.anyOf[${index}]`),
    );
  }

  if (node.type === "object") {
    const propertyNames = Object.keys(node.properties ?? {}).sort();
    const requiredNames = [...(node.required ?? [])].sort();

    assert.equal(
      node.additionalProperties,
      false,
      `${path}: strict objects must set additionalProperties=false`,
    );
    assert.deepEqual(
      requiredNames,
      propertyNames,
      `${path}: every declared property must be listed in required`,
    );
  }

  for (const [name, child] of Object.entries(node.properties ?? {})) {
    assertStrictStructuredOutputSchema(child, `${path}.properties.${name}`);
  }

  if (node.items) {
    assertStrictStructuredOutputSchema(node.items, `${path}.items`);
  }
}

test("runtime response schema satisfies OpenAI strict Structured Outputs rules", () => {
  assertStrictStructuredOutputSchema(
    AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as SchemaNode,
  );
});

test("runtime response schema matches the documented v1 JSON contract", () => {
  const documentedSchema = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "docs/DEXCALC_AGENT_RESPONSE_V1.schema.json"),
      "utf8",
    ),
  );
  assert.deepEqual(AGENT_STRUCTURED_RESPONSE_SCHEMA, documentedSchema);
});


test("summaryText is documented as a one-line notification and preview fallback", () => {
  const summaryText = (AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as SchemaNode).properties?.summaryText;
  assert.equal(
    summaryText?.description,
    "One-line plain-text fallback for notifications and previews only. It must not shorten, replace, or repeat the full conversational answer in blocks.",
  );
});


test("document_reference is a strict metadata-only block for existing Library resources", () => {
  const schema = AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as SchemaNode;
  const blocks = schema.properties?.blocks?.items?.anyOf ?? [];
  const reference = blocks.find((block) =>
    block.properties?.type?.enum?.includes("document_reference"),
  );
  assert.ok(reference, "document_reference block must be part of the response schema");
  assert.deepEqual(reference.properties?.document?.properties?.resourceType?.enum, [
    "uploaded_file", "generated_artifact",
  ]);
  assert.deepEqual(reference.properties?.document?.required, [
    "resourceType", "resourceId", "title", "description", "fileName", "contentType",
    "byteSize", "pageCount", "sourceThreadTitle", "summary",
  ]);
  assert.equal(reference.properties?.document?.additionalProperties, false);
});
