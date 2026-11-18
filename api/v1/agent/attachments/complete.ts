import type { VercelRequest, VercelResponse } from "@vercel/node";
import { completeAgentAttachmentUpload } from "../../../../src/server/agent-attachments.js";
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
  if (!validUuid(body.attachmentId)) {
    sendError(res, 400, "INVALID_ATTACHMENT_ID", "A valid attachmentId is required.");
    return;
  }
  try {
    const attachment = await completeAgentAttachmentUpload(context.db, {
      userId: context.user.id,
      attachmentId: body.attachmentId,
      reportedByteSize: typeof body.byteSize === "number" ? body.byteSize : undefined,
      sha256: typeof body.sha256 === "string" ? body.sha256 : undefined,
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, attachment });
  } catch (error) {
    const code = error instanceof Error ? error.message : "ATTACHMENT_COMPLETE_FAILED";
    const status = code === "ATTACHMENT_NOT_FOUND" ? 404
      : code === "ATTACHMENT_NOT_PENDING" ? 409
      : code === "ATTACHMENT_OBJECT_NOT_UPLOADED" ? 409
      : code === "ATTACHMENT_UPLOAD_EXPIRED" ? 410
      : 400;
    sendError(res, status, code, "DexCalc could not verify the uploaded attachment.");
  }
}
