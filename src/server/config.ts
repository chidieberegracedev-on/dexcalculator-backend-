const read = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

export const serverConfig = {
  appEnv: read("DEXCALC_APP_ENV") ?? "development",
  supabaseUrl: read("SUPABASE_URL"),
  supabasePublishableKey: read("SUPABASE_PUBLISHABLE_KEY"),
  supabaseSecretKey: read("SUPABASE_SECRET_KEY"),
  openaiApiKey: read("OPENAI_API_KEY"),
  openaiModelId: read("OPENAI_MODEL_ID") ?? "gpt-6-luna",
  openaiFastModelId: read("OPENAI_FAST_MODEL_ID") ?? read("OPENAI_MODEL_ID") ?? "gpt-6-luna",
  openaiBuildModelId: read("OPENAI_BUILD_MODEL_ID") ?? read("OPENAI_MODEL_ID") ?? "gpt-6-luna",
  // Token streaming of chat answers; set AGENT_STREAMING=false to fall back to one-shot answers.
  agentStreamingEnabled: (read("AGENT_STREAMING") ?? "true").toLowerCase() !== "false",
  agentV2Enabled: ["true", "1"].includes((read("AGENT_V2") ?? "").toLowerCase()),
  // Optional comma-separated Supabase Auth user UUIDs for controlled V2 rollout.
  agentV2UserIds: (read("AGENT_V2_USER_IDS") ?? "").split(",").map((value) => value.trim()).filter((value) => /^[0-9a-f-]{36}$/i.test(value)),
};

export const requiredEnvironment = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "OPENAI_API_KEY",
] as const;

export function getMissingEnvironment(): string[] {
  return requiredEnvironment.filter((key) => !read(key));
}


/** Global rollout stays off by default; allowlisted accounts can test V2 safely. */
export function isAgentV2EnabledForUser(userId?: string | null): boolean {
  if (serverConfig.agentV2Enabled) return true;
  if (!userId) return false;
  return serverConfig.agentV2UserIds.includes(userId);
}
