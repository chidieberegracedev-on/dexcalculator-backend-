import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyRequestUser, sendAuthError } from "../../../src/server/auth.js";
import { getAgentSkillRegistry } from "../../../src/server/agent-skill-manager.js";

function readQueryList(value: string | string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const parts = Array.isArray(value) ? value : [value];
  return parts.flatMap((part) => part.split(","))
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 100);
}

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

  const auth = await verifyRequestUser(req);
  if (!auth.ok) {
    sendAuthError(res, auth);
    return;
  }

  const availableToolIds = readQueryList(req.query.availableToolIds);
  const availableContextIds = readQueryList(req.query.availableContextIds);
  const skills = getAgentSkillRegistry({ availableToolIds, availableContextIds });

  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({
    ok: true,
    registryVersion: "2",
    skills,
    toolArgumentSchemas: {
      status: "awaiting_android_registry",
      message: "Per-tool JSON argument schemas must be imported from the Android AgentLocalToolRegistry before server-side argument validation is enabled.",
    },
  });
}
