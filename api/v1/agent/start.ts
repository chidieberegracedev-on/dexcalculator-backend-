import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  failRunSafely,
  getBody,
  getRunEvents,
  getThreadMessages,
  getLatestThreadInteraction,
  handleAgentAuth,
  ensureThread,
  beginRun,
  createGeminiInteraction,
  processInteraction,
  successEnvelope,
  requireGeminiConfig,
  sendError,
} from "../../../src/server/agent-runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }

  const context = await handleAgentAuth(req, res);
  if (!context) return;
  if (!requireGeminiConfig(res)) return;

  const body = getBody(req);
  const rawMessage = typeof body.prompt === "string" ? body.prompt : body.message;
  const message = typeof rawMessage === "string" ? rawMessage.trim() : "";
  if (!message || message.length > 8000) {
    sendError(res, 400, "INVALID_MESSAGE", "Message is required and must be 8,000 characters or fewer.");
    return;
  }

  let runId: string | null = null;
  try {
    const threadIdInput = body.conversationId ?? body.threadId ?? null;
    const thread = await ensureThread(context.db, context.user.id, threadIdInput, message);
    if (!thread) {
      sendError(res, 404, "THREAD_NOT_FOUND", "The requested conversation was not found.");
      return;
    }

    const previousInteractionId = await getLatestThreadInteraction(
      context.db,
      thread.id,
      context.user.id,
    );

    runId = await beginRun({
      db: context.db,
      userId: context.user.id,
      threadId: thread.id,
      message,
    });

    const interaction = await createGeminiInteraction({
      message,
      clientContext: body.clientContext,
      previousInteractionId: previousInteractionId ?? undefined,
    });

    const result = await processInteraction({
      db: context.db,
      interaction,
      runId,
      threadId: thread.id,
      userId: context.user.id,
      clientContext: body.clientContext,
    });

    res.setHeader("Cache-Control", "private, no-store");
    const envelope = successEnvelope(thread.id, runId, result);
    envelope.events = await getRunEvents(context.db, runId, context.user.id);
    envelope.messages = await getThreadMessages(context.db, thread.id, context.user.id);
    res.status(200).json(envelope);
  } catch (error) {
    if (runId) await failRunSafely(context.db, runId, context.user.id, error);
    sendError(res, 502, "AGENT_START_FAILED", "DexCalc Agent could not start this request. Please try again.");
  }
}
