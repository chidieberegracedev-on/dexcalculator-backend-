import type { VercelRequest, VercelResponse } from "@vercel/node";
import startAgent from "../../agent/start.js";
import { getBody, sendError, validUuid } from "../../../../src/server/agent-runtime.js";

function messageId(req: VercelRequest): string | null {
  const value = req.query.messageId;
  return Array.isArray(value) ? value[0] ?? null : typeof value === "string" ? value : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }
  const id = messageId(req);
  if (!validUuid(id)) {
    sendError(res, 400, "MESSAGE_ID_INVALID", "A valid assistant message ID is required.");
    return;
  }
  const body = getBody(req);
  const delegatedRequest = Object.assign(Object.create(req), {
    body: { ...body, regenerateMessageId: id },
  }) as VercelRequest;
  await startAgent(delegatedRequest, res);
}
