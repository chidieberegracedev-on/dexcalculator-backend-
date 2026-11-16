import { createClient } from "@supabase/supabase-js";
import { serverConfig } from "./config.js";

export function createSupabaseAdminClient() {
  const { supabaseUrl, supabaseSecretKey } = serverConfig;
  if (!supabaseUrl || !supabaseSecretKey) {
    throw new Error("SUPABASE_SERVER_CONFIGURATION_MISSING");
  }

  return createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
