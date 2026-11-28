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

export async function handleArtifactLibraryList(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET.");
    return;
  }
  const context = await handleAgentAuth(req, res);
  if (!context) return;
  const rawLimit = queryString(req.query.limit);
  const limit = rawLimit ? Number(rawLimit) : 30;
  const beforeCreatedAt = queryString(req.query.beforeCreatedAt);
  const beforeId = queryString(req.query.beforeId);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50
    || ((beforeCreatedAt.length > 0) !== (beforeId.length > 0))
    || (beforeCreatedAt.length > 0 && (!Number.isFinite(Date.parse(beforeCreatedAt)) || !validUuid(beforeId)))) {
    sendError(res, 400, "ARTIFACT_LIST_REQUEST_INVALID",
      "limit must be between 1 and 50; older pages require beforeCreatedAt and beforeId.");
    return;
  }
  try {
    let query = context.db.from("agent_artifacts")
      .select("id,thread_id,message_id,artifact_type,title,description,entry_file,download_file_name,download_content_type,format,source_format,preview_kind,file_count,byte_size,version,created_at")
      .eq("user_id", context.user.id).eq("status", "ready");
    if (beforeCreatedAt && beforeId) {
      const timestamp = new Date(beforeCreatedAt).toISOString();
      query = query.or(`created_at.lt.${timestamp},and(created_at.eq.${timestamp},id.lt.${beforeId})`);
    }
    const { data, error } = await query.order("created_at", { ascending: false })
      .order("id", { ascending: false }).limit(limit + 1);
    if (error) throw new Error("ARTIFACT_LIST_READ_FAILED");
    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({
      ok: true,
      artifacts: page.map((row) => ({
        artifactId: String(row.id),
        threadId: String(row.thread_id),
        messageId: typeof row.message_id === "string" ? row.message_id : null,
        artifactType: String(row.artifact_type),
        title: String(row.title),
        description: String(row.description ?? ""),
        fileName: String(row.download_file_name),
        mimeType: String(row.download_content_type),
        format: typeof row.format === "string" ? row.format : null,
        sourceFormat: typeof row.source_format === "string" ? row.source_format : null,
        previewKind: typeof row.preview_kind === "string" ? row.preview_kind : null,
        fileCount: Number(row.file_count ?? 1),
        byteSize: Number(row.byte_size ?? 0),
        version: Number(row.version ?? 1),
        createdAt: String(row.created_at),
      })),
      hasMore,
      nextCursor: hasMore && last ? { createdAt: new Date(String(last.created_at)).toISOString(), id: String(last.id) } : null,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_LIST_FAILED";
    sendError(res, 502, code, "DexCalc could not load your generated artifact library.");
  }
}

export async function handleArtifactLibraryRename(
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
  const title = typeof body.title === "string"
    ? body.title.replace(/[\\u0000-\\u001f\\u007f]/g, "").trim().slice(0, 120) : "";
  if (!validUuid(body.artifactId) || !title) {
    sendError(res, 400, "ARTIFACT_RENAME_REQUEST_INVALID", "Provide artifactId and a non-empty title.");
    return;
  }
  try {
    const { data, error } = await context.db.from("agent_artifacts").update({
      title, updated_at: new Date().toISOString(),
    }).eq("id", body.artifactId).eq("user_id", context.user.id).eq("status", "ready")
      .select("id,title,updated_at").maybeSingle();
    if (error) throw new Error("ARTIFACT_RENAME_FAILED");
    if (!data) { sendError(res, 404, "ARTIFACT_NOT_FOUND", "The artifact was not found."); return; }
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, artifactId: String(data.id), title: String(data.title), updatedAt: String(data.updated_at) });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_RENAME_FAILED";
    sendError(res, 502, code, "DexCalc could not rename this artifact.");
  }
}

export async function handleArtifactLibraryDelete(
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
  if (!validUuid(body.artifactId) || body.confirm !== true) {
    sendError(res, 400, "ARTIFACT_DELETE_CONFIRMATION_REQUIRED", "Provide artifactId and confirm:true.");
    return;
  }
  try {
    const { data, error } = await context.db.from("agent_artifacts").update({
      status: "deleted", updated_at: new Date().toISOString(),
    }).eq("id", body.artifactId).eq("user_id", context.user.id).eq("status", "ready")
      .select("id").maybeSingle();
    if (error) throw new Error("ARTIFACT_DELETE_FAILED");
    if (!data) { sendError(res, 404, "ARTIFACT_NOT_FOUND", "The artifact was not found."); return; }
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, artifactId: body.artifactId, deleted: true, softDeleted: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ARTIFACT_DELETE_FAILED";
    sendError(res, 502, code, "DexCalc could not remove this artifact from your library.");
  }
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
