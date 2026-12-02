import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  cancelOpenAIResponse,
  getBody,
  getInteractionState,
  getOwnedRun,
  getRunEvents,
  getThreadMessages,
  handleAgentAuth,
  isRecord,
  toAndroidRunStatus,
  insertAgentRunEvent,
  sendError,
  updateAgentRun,
  validUuid,
} from "../../../src/server/agent-runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }

  const context = await handleAgentAuth(req, res);
  if (!context) return;

  const body = getBody(req);
  if (!validUuid(body.runId)) {
    sendError(res, 400, "INVALID_RUN_ID", "A valid runId is required.");
    return;
  }

  try {
    const run = await getOwnedRun(context.db, body.runId, context.user.id);
    if (!run) {
      sendError(res, 404, "RUN_NOT_FOUND", "The requested agent run was not found.");
      return;
    }
    if (["completed", "failed", "cancelled"].includes(String(run.status))) {
      res.status(200).json({
        ok: true,
        threadId: run.thread_id,
        conversationId: run.thread_id,
        runId: body.runId,
        interactionId: null,
        status: toAndroidRunStatus(String(run.status)),
        events: await getRunEvents(context.db, body.runId, context.user.id),
        assistant: run.response ?? null,
        toolRequests: [],
        pendingToolRequests: [],
        pendingApprovals: [],
        activeSkills: [],
        messages: await getThreadMessages(context.db, String(run.thread_id), context.user.id),
        structuredResponse: run.response ?? null,
        errorCode: isRecord(run.error) && typeof run.error.code === "string" ? run.error.code : null,
        errorMessage: isRecord(run.error) && typeof run.error.message === "string" ? run.error.message : null,
        updatedAt: Date.parse(String(run.updated_at)) || Date.now(),
        approval: null,
      });
      return;
    }

    const state = await getInteractionState(context.db, body.runId);
    const interactionId = state?.provider_interaction_id;
    if (typeof interactionId === "string") {
      try { await cancelOpenAIResponse(interactionId); } catch { /* may already be terminal */ }
    }

    await updateAgentRun(context.db, body.runId, {
      status: "cancelled",
      completed_at: new Date().toISOString(),
    });
    const { error: assistantStatusError } = await (context.db as any).from("agent_messages")
      .update({ status: "failed", edited_at: new Date().toISOString() })
      .eq("run_id", body.runId).eq("user_id", context.user.id)
      .eq("role", "assistant").eq("is_hidden", false);
    if (assistantStatusError) throw new Error("AGENT_ASSISTANT_CANCEL_STATUS_WRITE_FAILED");
    await insertAgentRunEvent(context.db, body.runId, context.user.id, "cancelled", {
      label: "Cancelled by user",
      reason: typeof body.reason === "string" ? body.reason.slice(0, 300) : undefined,
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({
      ok: true,
      threadId: run.thread_id,
      conversationId: run.thread_id,
      runId: body.runId,
      interactionId: null,
      status: "cancelled",
      events: await getRunEvents(context.db, body.runId, context.user.id),
      assistant: null,
      toolRequests: [],
      pendingToolRequests: [],
      pendingApprovals: [],
      activeSkills: [],
      messages: await getThreadMessages(context.db, String(run.thread_id), context.user.id),
      structuredResponse: null,
      errorCode: null,
      errorMessage: null,
      updatedAt: Date.now(),
      approval: null,
    });
  } catch {
    sendError(res, 502, "AGENT_CANCEL_FAILED", "DexCalc Agent could not cancel this run.");
  }
}
