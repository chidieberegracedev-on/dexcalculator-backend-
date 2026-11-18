import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getBody, handleAgentAuth, sendError, validUuid } from "../../../../src/server/agent-runtime.js";
import { createAgentAttachmentUpload } from "../../../../src/server/agent-attachments.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }
  const context = await handleAgentAuth(req, res);
  if (!context) return;
  const body = getBody(req);

  if (!validUuid(body.threadId)
    || typeof body.fileName !== "string"
    || typeof body.contentType !== "string"
    || typeof body.byteSize !== "number") {
    sendError(res, 400, "INVALID_ATTACHMENT_METADATA", "Provide threadId, fileName, contentType and byteSize.");
    return;
  }

  try {
    const result = await createAgentAttachmentUpload(context.db, {
      userId: context.user.id,
      threadId: body.threadId,
      fileName: body.fileName,
      contentType: body.contentType,
      byteSize: body.byteSize,
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.status(201).json({
      ok: true,
      attachmentId: result.id,
      uploadUrl: result.uploadUrl,
      expiresInSeconds: result.expiresInSeconds,
      method: "PUT",
      headers: { "Content-Type": body.contentType },
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ATTACHMENT_UPLOAD_URL_FAILED";
    const status = code === "ATTACHMENT_THREAD_NOT_FOUND" ? 404
      : code === "ATTACHMENT_TYPE_NOT_ALLOWED" || code === "ATTACHMENT_SIZE_INVALID" ? 400 : 502;
    sendError(res, status, code, "DexCalc could not prepare this attachment upload.");
  }
}
