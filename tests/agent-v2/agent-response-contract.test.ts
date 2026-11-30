import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";

type SchemaNode = {
  type?: string;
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


test("v1.1 contract includes native action/document blocks, fixed calculator values and finite suggestion icons", () => {
  const schema = AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as {
    properties: { blocks: { items: { anyOf: Array<{ properties: Record<string, any> }> } }; continuationSuggestions: { items: { properties: Record<string, any> } } };
  };
  const variants = schema.properties.blocks.items.anyOf;
  const block = (type: string) => variants.find((variant) => variant.properties.type?.enum?.[0] === type);
  assert.ok(block("action_buttons"));
  assert.ok(block("document_reference"));

  for (const type of ["calculation_card", "plan_preview", "schedule_preview", "action_buttons"]) {
    const actions = block(type)?.properties.actions?.items;
    assert.ok(actions, `${type} has action items`);
    assert.ok(actions.properties.copyText);
    assert.ok(actions.required.includes("copyText"));
  }

  const calculator = block("interactive_calculator")?.properties.calculator;
  assert.ok(calculator?.properties.fixedInputs);
  assert.ok(calculator.required.includes("fixedInputs"));

  const iconType = schema.properties.continuationSuggestions.items.properties.iconType;
  assert.deepEqual(iconType.anyOf.find((item: any) => item.type === "string")?.enum, [
    "sparkle", "calendar", "document", "trend", "target", "calculator", "plan",
    "chart", "check", "copy", "file", "refresh", "alert",
  ]);
});
