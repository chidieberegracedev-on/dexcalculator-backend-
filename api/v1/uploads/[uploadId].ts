import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getLibraryUpload, softDeleteLibraryUpload } from "../../../src/server/agent-uploads.js";
import { handleAgentAuth, sendError, validUuid } from "../../../src/server/agent-runtime.js";

function uploadId(req: VercelRequest): string | null {
  const value = req.query.uploadId;
  return Array.isArray(value) ? value[0] ?? null : typeof value === "string" ? value : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const id = uploadId(req);
  if (!validUuid(id)) {
    sendError(res, 400, "UPLOAD_ID_INVALID", "A valid upload ID is required.");
    return;
  }
  const context = await handleAgentAuth(req, res);
  if (!context) return;

  try {
    if (req.method === "GET") {
      const upload = await getLibraryUpload(context.db, { userId: context.user.id, uploadId: id });
      if (!upload) {
        sendError(res, 404, "UPLOAD_NOT_FOUND", "This item is no longer in your library.");
        return;
      }
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({ ok: true, upload });
      return;
    }
    if (req.method === "DELETE") {
      const deleted = await softDeleteLibraryUpload(context.db, { userId: context.user.id, uploadId: id });
      if (!deleted) {
        sendError(res, 404, "UPLOAD_NOT_FOUND", "This item is no longer in your library.");
        return;
      }
      res.status(200).json({ ok: true, uploadId: id, deleted: true });
      return;
    }
    res.setHeader("Allow", "GET, DELETE");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or DELETE.");
  } catch (error) {
    const code = error instanceof Error ? error.message : "UPLOAD_REQUEST_FAILED";
    sendError(res, 502, code, "DexCalc could not complete this library request.");
  }
}
