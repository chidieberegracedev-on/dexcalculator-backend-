import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  loadAgentArtifactPreview,
  newArtifactAdminClient,
  resolveAgentArtifactFileLink,
  resolveAgentArtifactLinks,
  resolveAgentArtifactTypedPreview,
  setArtifactPreviewSecurityHeaders,
} from "./agent-artifacts.js";
import {
  getBody,
  handleAgentAuth,
  sendError,
  validUuid,
} from "./agent-runtime.js";

function queryString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export async function handleArtifactPreview(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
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

export async function handleArtifactResolve(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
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

export async function handleArtifactTypedPreview(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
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
    const preview = await resolveAgentArtifactTypedPreview(context.db, context.user.id, body.artifactId);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, preview });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_TYPED_PREVIEW_FAILED";
    const status = code === "ARTIFACT_NOT_FOUND" ? 404
      : code === "ARTIFACT_PREVIEW_SOURCE_INVALID" ? 422 : 502;
    sendError(res, status, code, "DexCalc could not prepare the typed preview for this artifact.");
  }
}

export async function handleArtifactResolveFile(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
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
