/**
 * DexCalc Agent response schema v1.1.
 *
 * v1.0 remains the default contract. Android opts into v1.1 by sending
 * clientContext.agentResponseSchemaVersion = "1.1" only after its sealed
 * block models and Compose renderers are ready.
 *
 * This is composed from the canonical v1.0 schema plus strict v1.1 block
 * definitions. Keep the exported JSON schema artifact in docs in sync.
 */
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "./agent-response-contract.js";

type JsonSchema = Record<string, any>;

const BASE = AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as JsonSchema;
const stringSchema = { type: "string" };
const nullable = (schema: JsonSchema) => ({
  anyOf: [schema, { type: "null" }],
});
const arrayOf = (items: JsonSchema) => ({ type: "array", items });
const strictObject = (properties: Record<string, JsonSchema>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const enumString = (...values: string[]) => ({ type: "string", enum: values });

const newBlockSchemas = [
  strictObject({
    id: stringSchema, type: enumString("code_block"),
    fallbackText: nullable(stringSchema), title: nullable(stringSchema),
    language: stringSchema, fileName: nullable(stringSchema), content: stringSchema,
  }),
  strictObject({
    id: stringSchema, type: enumString("citation"), fallbackText: nullable(stringSchema),
    text: stringSchema,
    sources: arrayOf(strictObject({
      id: stringSchema, title: stringSchema,
      url: nullable(stringSchema), publisher: nullable(stringSchema),
    })),
  }),
  strictObject({
    id: stringSchema, type: enumString("diagram"), fallbackText: nullable(stringSchema),
    title: nullable(stringSchema),
    nodes: arrayOf(strictObject({
      id: stringSchema, label: stringSchema, description: nullable(stringSchema),
    })),
    edges: arrayOf(strictObject({
      from: stringSchema, to: stringSchema, label: nullable(stringSchema),
    })),
    highlightNodeId: nullable(stringSchema),
  }),
  strictObject({
    id: stringSchema, type: enumString("options"), fallbackText: nullable(stringSchema),
    question: stringSchema, selectionMode: enumString("single", "multiple", "rank"),
    choices: arrayOf(strictObject({
      id: stringSchema, label: stringSchema, description: nullable(stringSchema),
    })),
    minSelections: nullable({ type: "integer" }),
    maxSelections: nullable({ type: "integer" }),
    submitLabel: stringSchema,
  }),
  strictObject({
    id: stringSchema, type: enumString("draft"), fallbackText: nullable(stringSchema),
    draftType: enumString("email", "message", "social_post", "other"),
    variants: arrayOf(strictObject({
      id: stringSchema, label: stringSchema,
      subject: nullable(stringSchema), body: stringSchema,
    })),
  }),
  strictObject({
    id: stringSchema, type: enumString("recipe"), fallbackText: nullable(stringSchema),
    title: stringSchema, baseServings: { type: "integer" },
    ingredients: arrayOf(strictObject({
      id: stringSchema, name: stringSchema,
      quantity: nullable({ type: "number" }),
      unit: nullable(stringSchema), amountText: stringSchema,
    })),
    steps: arrayOf(strictObject({
      id: stringSchema, title: stringSchema, text: stringSchema,
      timerSeconds: nullable({ type: "integer" }),
    })),
    notes: nullable(stringSchema),
  }),
  strictObject({
    id: stringSchema, type: enumString("map"), fallbackText: nullable(stringSchema),
    title: nullable(stringSchema), mode: enumString("markers", "itinerary"),
    locations: arrayOf(strictObject({
      id: stringSchema, name: stringSchema,
      latitude: nullable({ type: "number" }),
      longitude: nullable({ type: "number" }),
      placeId: nullable(stringSchema), note: nullable(stringSchema),
      dayLabel: nullable(stringSchema),
    })),
    travelMode: nullable(enumString("walking", "cycling", "driving")),
  }),
  strictObject({
    id: stringSchema, type: enumString("sports"), fallbackText: nullable(stringSchema),
    title: nullable(stringSchema), league: stringSchema, asOf: stringSchema,
    sourceName: stringSchema, sourceUrl: nullable(stringSchema),
    games: arrayOf(strictObject({
      id: stringSchema, homeTeam: stringSchema, awayTeam: stringSchema,
      homeScore: nullable({ type: "number" }), awayScore: nullable({ type: "number" }),
      status: enumString("scheduled", "live", "final", "postponed", "cancelled", "unknown"),
      statusText: nullable(stringSchema),
    })),
    standings: arrayOf(strictObject({
      id: stringSchema, team: stringSchema,
      played: nullable({ type: "integer" }), wins: nullable({ type: "integer" }),
      draws: nullable({ type: "integer" }), losses: nullable({ type: "integer" }),
      points: nullable({ type: "integer" }), rank: nullable({ type: "integer" }),
    })),
  }),
  strictObject({
    id: stringSchema, type: enumString("election"), fallbackText: nullable(stringSchema),
    title: stringSchema, jurisdiction: stringSchema, race: stringSchema,
    asOf: stringSchema, sourceName: stringSchema, sourceUrl: nullable(stringSchema),
    candidates: arrayOf(strictObject({
      id: stringSchema, name: stringSchema, party: nullable(stringSchema),
      votes: nullable({ type: "number" }), voteShare: nullable({ type: "number" }),
      status: enumString("leading", "trailing", "declared", "unknown"),
    })),
  }),
  strictObject({
    id: stringSchema, type: enumString("images"), fallbackText: nullable(stringSchema),
    query: stringSchema,
    images: arrayOf(strictObject({
      id: stringSchema, url: stringSchema, altText: stringSchema,
      caption: nullable(stringSchema), sourceName: nullable(stringSchema),
    })),
  }),
  strictObject({
    id: stringSchema, type: enumString("connector"), fallbackText: nullable(stringSchema),
    title: stringSchema, description: stringSchema,
    connectors: arrayOf(strictObject({
      id: stringSchema, name: stringSchema, providerId: stringSchema,
      reason: stringSchema,
      connectionState: enumString("connected", "not_connected", "unavailable"),
      actionLabel: nullable(stringSchema),
    })),
  }),
];

const baseBlockSchemas = (BASE.properties.blocks.items.anyOf as JsonSchema[])
  .map((block) => ({
    ...block,
    properties: {
      ...block.properties,
      fallbackText: nullable(stringSchema),
    },
    required: [...block.required, "fallbackText"],
  }));

export const AGENT_STRUCTURED_RESPONSE_SCHEMA_V1_1 = {
  ...BASE,
  properties: {
    ...BASE.properties,
    schemaVersion: { type: "string", enum: ["1.1"] },
    blocks: {
      type: "array",
      items: { anyOf: [...baseBlockSchemas, ...newBlockSchemas] },
    },
  },
} as const;
