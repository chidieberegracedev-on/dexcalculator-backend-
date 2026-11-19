import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveAgentAttachments } from "../../../../src/server/agent-attachments.js";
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
  if (!validUuid(body.threadId)
    || !Array.isArray(body.attachmentIds)
    || body.attachmentIds.length > 8
    || body.attachmentIds.some((id) => !validUuid(id))) {
    sendError(res, 400, "INVALID_ATTACHMENT_LOOKUP", "Provide a valid threadId and up to 8 attachment IDs.");
    return;
  }

  try {
    const attachments = await resolveAgentAttachments(context.db, {
      userId: context.user.id,
      threadId: body.threadId,
      attachmentIds: body.attachmentIds as string[],
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({
      ok: true,
      attachments: attachments.map(({ id, fileName, contentType, byteSize, signedUrl }) => ({
        id, fileName, contentType, byteSize, previewUrl: signedUrl,
        previewExpiresInSeconds: 15 * 60,
      })),
    });
  } catch {
    sendError(res, 404, "ATTACHMENT_LOOKUP_FAILED", "One or more attachments could not be found for this conversation.");
  }
}
