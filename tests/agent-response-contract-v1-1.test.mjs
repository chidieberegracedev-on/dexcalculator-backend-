import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schema = JSON.parse(await readFile(new URL("../docs/DEXCALC_AGENT_RESPONSE_V1_1.schema.json", import.meta.url), "utf8"));
const schemaV1 = JSON.parse(await readFile(new URL("../docs/DEXCALC_AGENT_RESPONSE_V1.schema.json", import.meta.url), "utf8"));
const fixture = JSON.parse(await readFile(new URL("./fixtures/agent-response-v1-1.fixture.json", import.meta.url), "utf8"));

function validate(schemaNode, value, path = "$") {
  if (Array.isArray(schemaNode.anyOf)) {
    const failures = [];
    for (const candidate of schemaNode.anyOf) {
      try { validate(candidate, value, path); return; }
      catch (error) { failures.push(error.message); }
    }
    throw new Error(`${path}: value did not match any allowed schema branch: ${failures.join(" | ")}`);
  }

  if (schemaNode.enum) {
    assert.ok(schemaNode.enum.includes(value), `${path}: unexpected enum value ${String(value)}`);
  }

  if (schemaNode.type === "null") {
    assert.equal(value, null, `${path}: expected null`);
    return;
  }
  if (schemaNode.type === "string") assert.equal(typeof value, "string", `${path}: expected string`);
  if (schemaNode.type === "boolean") assert.equal(typeof value, "boolean", `${path}: expected boolean`);
  if (schemaNode.type === "integer") assert.ok(Number.isInteger(value), `${path}: expected integer`);
  if (schemaNode.type === "number") assert.ok(typeof value === "number" && Number.isFinite(value), `${path}: expected finite number`);

  if (schemaNode.type === "object") {
    assert.ok(value && typeof value === "object" && !Array.isArray(value), `${path}: expected object`);
    const properties = schemaNode.properties ?? {};
    for (const key of schemaNode.required ?? []) {
      assert.ok(Object.hasOwn(value, key), `${path}: missing required key ${key}`);
    }
    if (schemaNode.additionalProperties === false) {
      for (const key of Object.keys(value)) assert.ok(Object.hasOwn(properties, key), `${path}: unexpected key ${key}`);
    }
    for (const [key, childSchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) validate(childSchema, value[key], `${path}.${key}`);
    }
  }

  if (schemaNode.type === "array") {
    assert.ok(Array.isArray(value), `${path}: expected array`);
    value.forEach((item, index) => validate(schemaNode.items, item, `${path}[${index}]`));
  }
}

function allObjectsAreStrict(node, path = "$") {
  if (!node || typeof node !== "object") return;
  if (node.type === "object") {
    assert.equal(node.additionalProperties, false, `${path}: object must reject additional properties`);
    const propertyNames = Object.keys(node.properties ?? {}).sort();
    const requiredNames = [...(node.required ?? [])].sort();
    assert.deepEqual(requiredNames, propertyNames, `${path}: every declared property must be required`);
  }
  for (const [key, child] of Object.entries(node)) {
    if (child && typeof child === "object") allObjectsAreStrict(child, `${path}.${key}`);
  }
}

const blockSchemas = schema.properties.blocks.items.anyOf;
const blockType = (blockSchema) => blockSchema.properties.type.enum[0];

test("v1.1 is explicitly versioned and strict", () => {
  assert.deepEqual(schema.properties.schemaVersion.enum, ["1.1"]);
  allObjectsAreStrict(schema);
});

test("v1.1 includes Stage 1 and Stage 2 renderer types", () => {
  const types = new Set(blockSchemas.map(blockType));
  for (const type of [
    "heading","paragraph","list","table","metrics","chart","calculation_card",
    "plan_preview","schedule_preview","checklist","document_summary","copy_card",
    "partial_result","error_card","code_block","citation","diagram","options",
    "draft","recipe","map","sports","election","images","connector"
  ]) assert.ok(types.has(type), `missing block type: ${type}`);
  assert.equal(types.size, 25);
  assert.ok(!types.has("approval_card"), "approval must stay in the trusted run envelope");
  for (const block of blockSchemas) {
    assert.ok(block.required.includes("fallbackText"), `${blockType(block)} must require fallbackText`);
  }
});

test("the Stage 1/2 contract fixture validates against v1.1", () => {
  validate(schema, fixture);
  const ids = fixture.blocks.map(block => block.id);
  assert.equal(new Set(ids).size, ids.length, "block IDs must be unique within a response");
});

test("v1.0 remains the unchanged default and does not advertise v1.1 types", () => {
  assert.deepEqual(schemaV1.properties.schemaVersion.enum, ["1.0"]);
  const v1Types = new Set(schemaV1.properties.blocks.items.anyOf.map(blockType));
  for (const type of ["code_block","citation","diagram","options","draft","recipe","map","sports","election","images","connector"]) {
    assert.ok(!v1Types.has(type), `v1.0 must not contain ${type}`);
  }
});
