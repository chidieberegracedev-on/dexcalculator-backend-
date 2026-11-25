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
  agentV2Enabled: ["true", "1"].includes((read("AGENT_V2") ?? "").toLowerCase()),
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
