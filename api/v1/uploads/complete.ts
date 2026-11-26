import type { VercelRequest, VercelResponse } from "@vercel/node";
import { completeLibraryUpload, normalizeUploadHash } from "../../../src/server/agent-uploads.js";
import { getBody, handleAgentAuth, sendError, validUuid } from "../../../src/server/agent-runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }
  const context = await handleAgentAuth(req, res);
  if (!context) return;
  const body = getBody(req);
  if (!validUuid(body.uploadId) || (body.sha256 !== undefined && !normalizeUploadHash(body.sha256))) {
    sendError(res, 400, "UPLOAD_COMPLETE_REQUEST_INVALID", "Provide an uploadId and an optional SHA-256 hash.");
    return;
  }
  try {
    const result = await completeLibraryUpload(context.db, {
      userId: context.user.id,
      uploadId: body.uploadId,
      sha256: normalizeUploadHash(body.sha256),
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, ...result });
  } catch (error) {
    const code = error instanceof Error ? error.message : "UPLOAD_COMPLETE_FAILED";
    const status = code === "UPLOAD_NOT_FOUND" ? 404
      : code === "UPLOAD_EXPIRED" ? 410
      : ["UPLOAD_NOT_PENDING","UPLOAD_OBJECT_MISSING"].includes(code) ? 409
      : code.startsWith("UPLOAD_") ? 400 : 502;
    sendError(res, status, code, "DexCalc could not verify this upload. Check the file and try again.");
  }
}
