const read = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

export const serverConfig = {
  appEnv: read("DEXCALC_APP_ENV") ?? "development",
  supabaseUrl: read("SUPABASE_URL"),
  supabasePublishableKey: read("SUPABASE_PUBLISHABLE_KEY"),
  supabaseSecretKey: read("SUPABASE_SECRET_KEY"),
  geminiApiKey: read("GEMINI_API_KEY"),
  geminiModelId: read("GEMINI_MODEL_ID"),
};

export const requiredEnvironment = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY",
  "GEMINI_MODEL_ID",
] as const;

export function getMissingEnvironment(): string[] {
  return requiredEnvironment.filter((key) => !read(key));
}
