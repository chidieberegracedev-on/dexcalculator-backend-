import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleAgentAuth, getBody, sendError, validUuid } from "../../../../src/server/agent-runtime.js";
import { resolveAgentArtifactFileLink } from "../../../../src/server/agent-artifacts.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }

  const context = await handleAgentAuth(req, res);
  if (!context) return;

  const body = getBody(req);
  const relativePath = typeof body.path === "string" ? body.path : "";
  if (!validUuid(body.artifactId) || !relativePath || relativePath.length > 180) {
    sendError(res, 400, "INVALID_ARTIFACT_FILE", "A valid artifactId and relative file path are required.");
    return;
  }

  try {
    const file = await resolveAgentArtifactFileLink(
      context.db,
      context.user.id,
      body.artifactId,
      relativePath,
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, artifactId: body.artifactId, path: relativePath, ...file });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_FILE_RESOLVE_FAILED";
    const status = code === "ARTIFACT_PATH_INVALID" ? 400
      : code === "ARTIFACT_NOT_FOUND" || code === "ARTIFACT_FILE_NOT_FOUND" ? 404 : 502;
    sendError(res, status, code, "The requested project file could not be resolved for this account.");
  }
}
