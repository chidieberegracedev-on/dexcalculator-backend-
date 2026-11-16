import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getMissingEnvironment, serverConfig } from "../src/server/config.js";
import { createSupabaseAdminClient } from "../src/server/supabase-admin.js";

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
  const geminiConfigured = Boolean(
    serverConfig.geminiApiKey && serverConfig.geminiModelId,
  );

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

  const ready = missing.length === 0 && supabaseReachable;

  res.setHeader("Cache-Control", "no-store");
  res.status(ready ? 200 : 503).json({
    ok: ready,
    status: ready ? "ok" : "degraded",
    region: "dub1",
    version: "0.1.0",
    service: "dexcalc-backend",
    environment: serverConfig.appEnv,
    checks: {
      supabaseConfigured,
      supabaseReachable,
      geminiConfigured,
    },
    missingEnvironment: missing,
    timestamp: Date.now(),
    timestampIso: new Date().toISOString(),
  });
}
