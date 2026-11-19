import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveAgentArtifactLinks } from "../../../../src/server/agent-artifacts.js";
import { getBody, handleAgentAuth, sendError, validUuid } from "../../../../src/server/agent-runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }
  const context = await handleAgentAuth(req, res);
  if (!context) return;
  const body = getBody(req);
  if (!validUuid(body.artifactId)) {
    sendError(res, 400, "INVALID_ARTIFACT_ID", "A valid artifactId is required.");
    return;
  }
  try {
    const links = await resolveAgentArtifactLinks(context.db, context.user.id, body.artifactId);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, ...links });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_RESOLVE_FAILED";
    sendError(res, code === "ARTIFACT_NOT_FOUND" ? 404 : 502, code,
      "The artifact could not be resolved for this account.");
  }
}
