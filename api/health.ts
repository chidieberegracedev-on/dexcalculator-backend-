import type { VercelRequest, VercelResponse } from "@vercel/node";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../src/server/agent-response-contract.js";
import { getMissingEnvironment, serverConfig } from "../src/server/config.js";
import { createSupabaseAdminClient } from "../src/server/supabase-admin.js";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Read the block types from the exact schema used by the production model call.
 * This prevents the health endpoint from drifting away from the renderer contract.
 */
function getSupportedResponseBlockTypes(): string[] {
  const schema = AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as JsonRecord;
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const blocks = isRecord(properties.blocks) ? properties.blocks : {};
  const items = isRecord(blocks.items) ? blocks.items : {};
  const variants = Array.isArray(items.anyOf) ? items.anyOf : [];
  const blockTypes = new Set<string>();

  for (const variant of variants) {
    if (!isRecord(variant) || !isRecord(variant.properties)) continue;
    const typeSchema = variant.properties.type;
    if (!isRecord(typeSchema) || !Array.isArray(typeSchema.enum)) continue;
    for (const value of typeSchema.enum) {
      if (typeof value === "string") blockTypes.add(value);
    }
  }

  return [...blockTypes].sort();
}

/**
 * Source-reviewed implementation status against DexCalc Agent Backend Blueprint.
 * These are release checklist statuses, not live probes of every feature.
 */
const BLUEPRINT_PHASES = [
  {
    id: 0,
    name: "Reliability and quick wins",
    status: "partial",
    evidence: [
      "Authentication and environment checks",
      "Run idempotency and processing leases",
      "Strict structured response schema and contract validation",
    ],
    remaining: [
      "Fail-closed tool allowlisting when the device omits availableToolIds",
      "Complete per-call usage and cost telemetry, repair, and fallback acceptance checks",
    ],
  },
  {
    id: 1,
    name: "Router, prompt modules, and subsets",
    status: "pending",
    evidence: [],
    remaining: [
      "Route-specific model effort, prompt modules, schema subsets, and tool subsets",
      "The current runtime still uses a shared system instruction and full response schema",
    ],
  },
  {
    id: 2,
    name: "Backend-owned context and rolling summaries",
    status: "partial",
    evidence: [
      "Threads, messages, runs, and run events are persisted",
    ],
    remaining: [
      "Replace cross-turn provider response chaining with fully backend-assembled conversation context",
      "Add incremental rolling summaries and token-budgeted context assembly",
    ],
  },
  {
    id: 3,
    name: "Attachment extraction and retrieval",
    status: "partial",
    evidence: [
      "Private signed uploads, ownership checks, size/type validation, and attachment handoff to the model",
    ],
    remaining: [
      "Extract files once, create searchable chunks and manifests",
      "Add file.search and file.read retrieval instead of resending full files",
    ],
  },
  {
    id: 4,
    name: "User memory",
    status: "pending",
    evidence: [],
    remaining: [
      "Production memory extraction, retrieval, user controls, and incognito behavior have not been verified in the active runtime",
    ],
  },
  {
    id: 5,
    name: "Skill manager",
    status: "pending",
    evidence: [],
    remaining: [
      "Loadable skill packages and deterministic activation",
      "The current run envelope still reports activeSkills as an empty list",
    ],
  },
  {
    id: 6,
    name: "Artifact builds and progressive streaming",
    status: "partial",
    evidence: [
      "Private artifact materialization, preview, and download resolution",
      "Persisted run events and polling support",
    ],
    remaining: [
      "Separate plan/build generation pipeline",
      "Validated block-by-block SSE streaming",
    ],
  },
  {
    id: 7,
    name: "Optional web search and connectors",
    status: "not_enabled",
    evidence: [],
    remaining: [
      "Web search is not connected to the production agent",
      "External connectors remain optional",
    ],
  },
] as const;

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({
      ok: false,
      error: { code: "METHOD_NOT_ALLOWED", message: "Use GET." },
    });
    return;
  }

  const missing = getMissingEnvironment();
  const supabaseConfigured = Boolean(
    serverConfig.supabaseUrl
      && serverConfig.supabasePublishableKey
      && serverConfig.supabaseSecretKey,
  );
  const openaiConfigured = Boolean(
    serverConfig.openaiApiKey && serverConfig.openaiModelId,
  );
  const supportedResponseBlockTypes = getSupportedResponseBlockTypes();
  const responseSchemaLoaded = supportedResponseBlockTypes.length > 0;

  let supabaseReachable = false;
  if (supabaseConfigured) {
    try {
      const { error } = await createSupabaseAdminClient()
        .from("agent_threads")
        .select("id", { head: true, count: "exact" })
        .limit(1);
      supabaseReachable = !error;
    } catch {
      supabaseReachable = false;
    }
  }

  const ready = missing.length === 0 && supabaseReachable && responseSchemaLoaded;
  const phaseCounts = BLUEPRINT_PHASES.reduce(
    (counts, phase) => {
      counts[phase.status] += 1;
      return counts;
    },
    { complete: 0, partial: 0, pending: 0, not_enabled: 0 },
  );

  res.setHeader("Cache-Control", "no-store");
  res.status(ready ? 200 : 503).json({
    // Existing fields are preserved for current health-check consumers.
    ok: ready,
    status: ready ? "ok" : "degraded",
    region: "dub1",
    version: "0.1.0",
    service: "dexcalc-backend",
    environment: serverConfig.appEnv,
    checks: {
      supabaseConfigured,
      supabaseReachable,
      openaiConfigured,
      responseSchemaLoaded,
    },
    missingEnvironment: missing,

    // Identifies the exact source revision running behind this health response.
    deployment: {
      provider: "vercel",
      environment: process.env.VERCEL_ENV ?? serverConfig.appEnv,
      gitBranch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
      gitCommitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      deploymentUrl: process.env.VERCEL_URL ?? null,
    },

    // Android can compare this server contract with the block renderers in its APK.
    androidIntegration: {
      apiPrefix: "/api/v1/agent",
      responseVersion: "1.0",
      responseSchemaVersion: "1.0",
      primaryResponseField: "structuredResponse",
      legacyResponseField: "assistant",
      runEnvelopeFields: [
        "threadId",
        "runId",
        "status",
        "events",
        "pendingToolRequests",
        "pendingApprovals",
        "structuredResponse",
        "assistant",
      ],
      serverSupportedResponseBlockTypes: supportedResponseBlockTypes,
      compatibilityNote:
        "This is the server's emit-capability list, not proof that an installed Android build renders every block. Android should compare it with its locally supported renderers and safely handle unknown block types.",
    },

    // Checklist statuses are reviewed against the deployed source, not inferred
    // from environment-variable presence.
    blueprint: {
      name: "DexCalc Agent Backend Blueprint",
      assessment: "source_reviewed_release_checklist",
      corePhasesReady: false,
      webSearchEnabled: false,
      phaseCounts,
      phases: BLUEPRINT_PHASES,
    },

    timestamp: Date.now(),
    timestampIso: new Date().toISOString(),
  });
}
