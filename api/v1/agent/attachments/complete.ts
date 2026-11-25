import type { VercelRequest, VercelResponse } from "@vercel/node";
import { waitUntil } from "@vercel/functions";
import { isAgentV2EnabledForUser } from "../../../../src/server/config.js";
import { queueAgentAttachmentExtraction, processAgentAttachmentExtraction } from "../../../../src/server/agent-attachment-index.js";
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
    let responseAttachment = attachment;
    if (isAgentV2EnabledForUser(context.user.id)) {
      const queued = await queueAgentAttachmentExtraction(context.db, {
        attachmentId: body.attachmentId,
        userId: context.user.id,
      });
      if (queued) {
        // Pass the already-started promise; waitUntil keeps it alive after
        // this response, bounded by this function's configured platform limit.
        waitUntil(processAgentAttachmentExtraction(context.db, {
          attachmentId: body.attachmentId,
          userId: context.user.id,
        }));
      }
      const { data: extractionState } = await context.db.from("agent_attachments")
        .select("extraction_status")
        .eq("id", body.attachmentId)
        .eq("user_id", context.user.id)
        .maybeSingle();
      responseAttachment = {
        ...attachment,
        extractionStatus: String(extractionState?.extraction_status ?? (queued ? "queued" : "ready")),
      };
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, attachment: responseAttachment });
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
