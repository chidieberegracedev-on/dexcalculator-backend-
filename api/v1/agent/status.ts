import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  getGeminiInteraction,
  getInteractionState,
  getOwnedRun,
  handleAgentAuth,
  insertAgentRunEvent,
  isRecord,
  processInteraction,
  sendError,
  successEnvelope,
  updateAgentRun,
  validUuid,
} from "../../../src/server/agent-runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET.");
    return;
  }

  const context = await handleAgentAuth(req, res);
  if (!context) return;

  const rawRunId = req.query.runId;
  const runId = Array.isArray(rawRunId) ? rawRunId[0] : rawRunId;
  if (!validUuid(runId)) {
    sendError(res, 400, "INVALID_RUN_ID", "A valid runId query parameter is required.");
    return;
  }

  try {
    const run = await getOwnedRun(context.db, runId, context.user.id);
    if (!run) {
      sendError(res, 404, "RUN_NOT_FOUND", "The requested agent run was not found.");
      return;
    }

    let envelope = {
      status: String(run.status),
      events: [] as Array<Record<string, unknown>>,
      assistant: (run.response ?? null) as Record<string, unknown> | null,
      toolRequests: [] as Array<Record<string, unknown>>,
      approval: null as Record<string, unknown> | null,
    };

    if (run.status === "running") {
      const state = await getInteractionState(context.db, runId);
      if (typeof state?.provider_interaction_id === "string") {
        const interaction = await getGeminiInteraction(state.provider_interaction_id);
        const processed = await processInteraction({
          db: context.db,
          interaction,
          runId,
          threadId: String(run.thread_id),
          userId: context.user.id,
          clientContext: isRecord(state?.provider_state) ? state.provider_state.clientContext : undefined,
        });
        envelope = {
          status: processed.status,
          events: processed.events,
          assistant: processed.assistant,
          toolRequests: processed.toolRequests,
          approval: processed.approval,
        };
      }
    } else if (run.status === "awaiting_tool" || run.status === "awaiting_approval") {
      const state = await getInteractionState(context.db, runId);
      const pending = Array.isArray(state?.pending_tool_calls)
        ? state.pending_tool_calls.filter(isRecord)
        : [];
      const approval = isRecord(state?.pending_approval) ? state.pending_approval : null;
      if (approval && isRecord(approval.toolCall)) {
        const call = approval.toolCall;
        envelope.approval = {
          approvalId: approval.approvalId,
          toolCallId: call.toolCallId,
          name: call.toolId,
          arguments: call.arguments,
          summary: approval.summary,
        };
      } else {
        envelope.toolRequests = pending.map((call) => ({
          toolCallId: call.toolCallId,
          name: call.toolId,
          arguments: call.arguments,
        }));
      }
    }

    const { data: eventRows } = await context.db.from("agent_run_events")
      .select("id,event_type,payload,created_at")
      .eq("run_id", runId)
      .eq("user_id", context.user.id)
      .order("id", { ascending: true })
      .limit(50);
    const events = (eventRows ?? []).map((row) => ({
      id: row.id,
      type: row.event_type,
      ...(isRecord(row.payload) ? row.payload : {}),
      createdAt: row.created_at,
    }));
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({
      ok: true,
      threadId: run.thread_id,
      runId,
      status: envelope.status,
      events,
      assistant: envelope.assistant,
      toolRequests: envelope.toolRequests,
      approval: envelope.approval,
    });
  } catch {
    sendError(res, 502, "AGENT_STATUS_FAILED", "DexCalc Agent status could not be retrieved.");
  }
}
