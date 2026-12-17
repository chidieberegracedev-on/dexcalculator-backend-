import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleMoneyManagerDailyJob, handleMoneyManagerActionResolution } from "../src/server/money-manager-http.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../src/server/agent-response-contract.js";
import { getMissingEnvironment, serverConfig } from "../src/server/config.js";
import { createSupabaseAdminClient } from "../src/server/supabase-admin.js";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Read supported blocks from the exact schema used by the model request.
 * This keeps the integration checklist aligned with the production contract.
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
 * Backend implementation status from the merged Phase 0–6 source and the
 * mandatory build pipeline. Phase 7 is optional in the supplied blueprint.
 */
const BLUEPRINT_PHASES = [
  {
    id: 0,
    name: "Reliability and quick wins",
    status: "complete",
    evidence: [
      "Fail-closed Android tool allowlisting and canonical tool ID intersection",
      "Strict response validation, safe fallback, idempotency and processing leases",
      "Per-response usage telemetry and automated Phase 0 tests/evals",
    ],
    remaining: [],
  },
  {
    id: 1,
    name: "Router, prompt modules, and subsets",
    status: "complete",
    evidence: [
      "Deterministic route planner with fast classification for ambiguous requests",
      "A minimal base-render prompt and schema; specialist renderer modules and tools are loaded only after on-demand skill discovery",
      "Per-route effort/output budgets and route metadata persistence",
    ],
    remaining: [],
  },
  {
    id: 2,
    name: "Backend-owned context and rolling summaries",
    status: "complete",
    evidence: [
      "Backend-owned message/context assembly and token budgeting",
      "Versioned rolling summaries, recent-turn retention, title normalization and branching",
      "50-turn context retention fixture passes",
    ],
    remaining: [],
  },
  {
    id: 3,
    name: "Attachment extraction and retrieval",
    status: "complete",
    evidence: [
      "Private upload verification and idempotent extract-once processing jobs",
      "PDF, Office, CSV and image extraction with chunking, manifests and table profiles",
      "Private search/read tools, ownership checks and prompt-injection-aware handling",
    ],
    remaining: [],
  },
  {
    id: 4,
    name: "User memory",
    status: "complete",
    evidence: [
      "Explicit consent, global pause, incognito isolation and user memory controls",
      "Evidence-backed memory operations, history, export and versioned user summary",
      "Sensitive identity, credential and health facts are excluded by policy and tests",
    ],
    remaining: [],
  },
  {
    id: 5,
    name: "Skill Manager",
    status: "complete",
    evidence: [
      "Eight versioned loadable skill packages and generated registry, including native-content renderer coverage",
      "Metadata-only skill search followed by one-skill-at-a-time activation; specialist prompts, schema blocks and tools are not preloaded",
      "Device-context readiness checks, original-intent write gating and per-tool validation for the 50-tool registry",
    ],
    remaining: [],
  },
  {
    id: 6,
    name: "Builds and progressive progress delivery",
    status: "complete",
    evidence: [
      "Resumable two-step private website, bundle and download build pipeline",
      "Per-file provider streaming, marker/path/size validation and private artifact materialization",
      "Persisted build progress events delivered through the existing Android status-polling envelope",
      "12-file plan/parser/size/response-contract fixture passes",
    ],
    remaining: [],
  },
  {
    id: 7,
    name: "Optional web search and connectors",
    status: "not_enabled",
    optional: true,
    evidence: [],
    remaining: [
      "Web search is not connected to the agent; this is an optional capability in the supplied blueprint",
      "External connectors remain optional",
    ],
  },
] as const;

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  // Money Manager endpoints share this existing Vercel function on Hobby deployments.
  // Rewrites preserve the public API paths and select the private handler via this query.
  const rawMoneyRoute = req.query.__dexcalc_money_route;
  const moneyRoute = Array.isArray(rawMoneyRoute) ? rawMoneyRoute[0] : rawMoneyRoute;
  if (moneyRoute === "daily") {
    await handleMoneyManagerDailyJob(req, res);
    return;
  }
  if (moneyRoute === "actions-resolve") {
    await handleMoneyManagerActionResolution(req, res);
    return;
  }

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
    // Existing fields remain unchanged for older health-check consumers.
    ok: ready,
    status: ready ? "ok" : "degraded",
    region: "dub1",
    version: "0.1.0",
    service: "dexcalc-backend",
    environment: process.env.VERCEL_ENV ?? serverConfig.appEnv,
    checks: {
      supabaseConfigured,
      supabaseReachable,
      openaiConfigured,
      responseSchemaLoaded,
      agentV2Enabled: serverConfig.agentV2Enabled,
    },
    missingEnvironment: missing,

    deployment: {
      provider: "vercel",
      environment: process.env.VERCEL_ENV ?? serverConfig.appEnv,
      gitBranch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
      gitCommitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      deploymentUrl: process.env.VERCEL_URL ?? null,
    },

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
        "The existing v1.0 response envelope and legacy assistant alias are preserved. This is the server emit-capability list, not proof that an installed Android build renders every block. Keep AGENT_V2 disabled until the Android renderer and tool registry have been checked against this contract.",
    },

    blueprint: {
      name: "DexCalc Agent Backend Blueprint",
      assessment: "merged_phase_0_to_6_implementation_and_automated_verification",
      implementationPass: true,
      corePhasesReady: true,
      phaseCounts,
      phases: BLUEPRINT_PHASES,
      automatedVerification: {
        pipeline: [
          "Generate eight skill packages",
          "TypeScript typecheck",
          "Strict response-contract validation",
          "Agent V2 unit tests",
          "Phase 0–6 route and capability evals",
        ],
        latestVerifiedUnitTests: { passed: 98, failed: 0 },
        latestVerifiedEvaluations: { passed: 109, failed: 0 },
        liveProviderBuildBenchmark: "not_run",
      },
      releaseIntegrationGate: {
        status: "pending_android_verification",
        agentV2Enabled: serverConfig.agentV2Enabled,
        androidRendererCompatibility: "must_be_checked_by_the_updated_android_client",
        runToolApprovalAndStatusPolling: "must_be_end_to_end_tested_from_android",
        twelveFileLiveProviderBuild: "not_run; deterministic twelve-file planning/parser fixture passed",
      },
      webSearchEnabled: false,
      webSearchRequiredForCorePass: false,
    },

    timestamp: Date.now(),
    timestampIso: new Date().toISOString(),
  });
}
