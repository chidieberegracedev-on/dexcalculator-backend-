import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getBody, handleAgentAuth, sendError, validUuid } from "../../../../src/server/agent-runtime.js";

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
  const context = await handleAgentAuth(req, res);
  if (!context) return;
  const body = getBody(req);
  const rating = body.rating;
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : null;
  if (rating !== "up" && rating !== "down" && rating !== null) {
    sendError(res, 400, "FEEDBACK_RATING_INVALID", "rating must be up, down, or null.");
    return;
  }

  const db = context.db as any;
  const { data: message, error: messageError } = await db.from("agent_messages")
    .select("id,role,is_hidden").eq("id", id).eq("user_id", context.user.id).maybeSingle();
  if (messageError) {
    sendError(res, 502, "FEEDBACK_MESSAGE_LOOKUP_FAILED", "DexCalc could not verify this response.");
    return;
  }
  if (!message || message.role !== "assistant" || message.is_hidden === true) {
    sendError(res, 404, "MESSAGE_NOT_FOUND", "This response is no longer available.");
    return;
  }

  if (rating === null) {
    const { error } = await db.from("agent_message_feedback").delete()
      .eq("message_id", id).eq("user_id", context.user.id);
    if (error) {
      sendError(res, 502, "FEEDBACK_CLEAR_FAILED", "DexCalc could not clear this feedback.");
      return;
    }
  } else {
    const { error } = await db.from("agent_message_feedback").upsert({
      message_id: id,
      user_id: context.user.id,
      rating,
      reason,
      updated_at: new Date().toISOString(),
    }, { onConflict: "message_id,user_id" });
    if (error) {
      sendError(res, 502, "FEEDBACK_SAVE_FAILED", "DexCalc could not save this feedback.");
      return;
    }
  }

  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({ ok: true, messageId: id, rating });
}
