import type { SupabaseClient } from "@supabase/supabase-js";

type JsonObject = Record<string, unknown>;

export interface AgentUsageContext {
  db: SupabaseClient;
  runId: string;
  userId: string;
  component: string;
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegativeInteger(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value) : 0;
}

/** Persist exactly the usage returned by the provider; never estimate model pricing. */
export async function recordAgentUsage(
  context: AgentUsageContext,
  response: JsonObject,
): Promise<void> {
  const usage = isRecord(response.usage) ? response.usage : {};
  const inputDetails = isRecord(usage.input_tokens_details) ? usage.input_tokens_details : {};
  const outputDetails = isRecord(usage.output_tokens_details) ? usage.output_tokens_details : {};
  const inputTokens = nonNegativeInteger(usage.input_tokens);
  const cachedInputTokens = nonNegativeInteger(inputDetails.cached_tokens);
  const outputTokens = nonNegativeInteger(usage.output_tokens);
  const totalTokens = nonNegativeInteger(usage.total_tokens) || inputTokens + outputTokens;

  const { error } = await context.db.from("agent_usage_events").insert({
    run_id: context.runId,
    user_id: context.userId,
    provider_response_id: typeof response.id === "string" ? response.id : null,
    component: context.component.slice(0, 40),
    model: typeof response.model === "string" ? response.model.slice(0, 120) : null,
    response_status: typeof response.status === "string" ? response.status.slice(0, 40) : "unknown",
    input_tokens: inputTokens,
    cached_input_tokens: cachedInputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
  });

  // Usage capture is part of the V2 acceptance criteria; surface write failures
  // so that a run cannot be marked successful while silently losing its metrics.
  if (error && error.code !== "23505") {
    throw new Error(`AGENT_USAGE_WRITE_FAILED: ${error.message}`);
  }
}
