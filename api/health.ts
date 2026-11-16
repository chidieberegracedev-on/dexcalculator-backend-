import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getMissingEnvironment, serverConfig } from "../src/server/config.js";

export default function handler(
  req: VercelRequest,
  res: VercelResponse,
): void {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({
      ok: false,
      error: { code: "METHOD_NOT_ALLOWED", message: "Use GET." },
    });
    return;
  }

  const missing = getMissingEnvironment();
  const configured = missing.length === 0;

  res.setHeader("Cache-Control", "no-store");
  res.status(configured ? 200 : 503).json({
    ok: configured,
    service: "dexcalc-backend",
    environment: serverConfig.appEnv,
    checks: {
      supabase: Boolean(serverConfig.supabaseUrl && serverConfig.supabasePublishableKey && serverConfig.supabaseSecretKey),
      gemini: Boolean(serverConfig.geminiApiKey && serverConfig.geminiModelId),
    },
    missingEnvironment: missing,
    timestamp: new Date().toISOString(),
  });
}
