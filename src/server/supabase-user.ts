import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverConfig } from "./config.js";

/**
 * A request-scoped Supabase client that carries the authenticated user's JWT.
 * RLS remains the primary boundary; Money Manager reads also add explicit user_id filters.
 */
export function createSupabaseUserClient(accessToken: string): SupabaseClient {
  const { supabaseUrl, supabasePublishableKey } = serverConfig;
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error("SUPABASE_USER_CONFIGURATION_MISSING");
  }
  if (!accessToken.trim()) throw new Error("SUPABASE_USER_TOKEN_MISSING");
  return createClient(supabaseUrl, supabasePublishableKey, {
    global: { headers: { Authorization: "Bearer " + accessToken } },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
