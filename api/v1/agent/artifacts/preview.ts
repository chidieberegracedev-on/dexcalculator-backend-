import type { VercelRequest, VercelResponse } from "@vercel/node";
import { loadAgentArtifactPreview, newArtifactAdminClient, setArtifactPreviewSecurityHeaders } from "../../../../src/server/agent-artifacts.js";
import { sendError, validUuid } from "../../../../src/server/agent-runtime.js";

function queryString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET.");
    return;
  }
  const artifactId = queryString(req.query.artifactId);
  const token = queryString(req.query.token);
  if (!validUuid(artifactId) || !token || token.length > 2048) {
    sendError(res, 400, "INVALID_ARTIFACT_PREVIEW", "A valid artifactId and preview token are required.");
    return;
  }
  try {
    const html = await loadAgentArtifactPreview(newArtifactAdminClient(), artifactId, token);
    setArtifactPreviewSecurityHeaders(res);
    res.status(200).send(html);
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_PREVIEW_FAILED";
    const status = code === "ARTIFACT_PREVIEW_EXPIRED" ? 410
      : code === "ARTIFACT_NOT_FOUND" ? 404 : 403;
    res.setHeader("Cache-Control", "private, no-store");
    sendError(res, status, code, "This website preview is unavailable or has expired. Request a fresh preview link.");
  }
}
