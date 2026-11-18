import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomUUID } from "node:crypto";
import {
  getOpenAIResponse,
  getInteractionState,
  getOwnedRun,
  getRunEvents,
  getThreadMessages,
  handleAgentAuth,
  toAndroidRunStatus,
  toApprovalRequest,
  isRecord,
  processInteraction,
  claimAgentRunProcessing,
  releaseAgentRunProcessing,
  failRunSafely,
  sendError,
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
      status: toAndroidRunStatus(String(run.status)),
      interactionId: null as string | null,
      events: [] as Array<Record<string, unknown>>,
      assistant: (run.response ?? null) as Record<string, unknown> | null,
      toolRequests: [] as Array<Record<string, unknown>>,
      approval: null as Record<string, unknown> | null,
    };

    let processingLeaseToken: string | null = null;
    let processingFailed = false;

    if (run.status === "running") {
      const state = await getInteractionState(context.db, runId);
      if (typeof state?.provider_interaction_id === "string") {
        const providerResponseId = state.provider_interaction_id;
        const response = await getOpenAIResponse(providerResponseId);
        const providerStatus = typeof response.status === "string" ? response.status : "in_progress";

        // Background Responses must be retrieved while queued/in_progress, but
        // they must not be run through processInteraction until terminal.
        // Previously every status poll called processInteraction even while the
        // same provider response was still active.
        if (["queued", "in_progress"].includes(providerStatus)) {
          envelope = {
            status: "running",
            interactionId: providerResponseId,
            events: [],
            assistant: null,
            toolRequests: [],
            approval: null,
          };
        } else if (state.last_processed_response_id === providerResponseId) {
          // A previous poll already handled this response. Return persisted state
          // rather than attempting to save the same assistant response again.
          envelope = {
            status: toAndroidRunStatus(String(run.status)),
            interactionId: providerResponseId,
            events: [],
            assistant: isRecord(run.response) ? run.response : null,
            toolRequests: [],
            approval: null,
          };
        } else {
          const leaseToken = randomUUID();
          const claimed = await claimAgentRunProcessing(context.db, runId, leaseToken, 30);
          if (claimed) {
            processingLeaseToken = leaseToken;
            try {
              const processed = await processInteraction({
                db: context.db,
                interaction: response,
                runId,
                threadId: String(run.thread_id),
                userId: context.user.id,
                clientContext: isRecord(state.provider_state) ? state.provider_state.clientContext : undefined,
              });
              envelope = {
                status: toAndroidRunStatus(processed.status),
                interactionId: processed.interactionId,
                events: processed.events,
                assistant: processed.assistant,
                toolRequests: processed.toolRequests,
                approval: processed.approval,
              };
              await releaseAgentRunProcessing(context.db, runId, leaseToken, providerResponseId);
              processingLeaseToken = null;
            } catch (error) {
              processingFailed = true;
              await failRunSafely(context.db, runId, context.user.id, error);
              await releaseAgentRunProcessing(context.db, runId, leaseToken);
              processingLeaseToken = null;
              throw error;
            }
          } else {
            // Another poller is processing the same response. Return the active
            // run state; the next normal poll will observe its committed result.
            envelope = {
              status: "running",
              interactionId: providerResponseId,
              events: [],
              assistant: null,
              toolRequests: [],
              approval: null,
            };
          }
        }
      }
    }
    } else if (run.status === "awaiting_tool" || run.status === "awaiting_approval") {
      const state = await getInteractionState(context.db, runId);
      const pending = Array.isArray(state?.pending_tool_calls)
        ? state.pending_tool_calls.filter(isRecord)
        : [];
      envelope.interactionId = typeof state?.provider_interaction_id === "string"
        ? state.provider_interaction_id : null;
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
      }
      envelope.toolRequests = pending.map((call) => {
        const toolId = typeof call.toolId === "string" ? call.toolId : "";
        const requiresApproval = ["plan.delete", "saved.delete", "history.delete", "calendar.delete_item"].includes(toolId);
        const riskClass = requiresApproval ? "DESTRUCTIVE_OR_SENSITIVE"
          : ["calc.save", "calc.attach_to_plan", "plan.create", "plan.rename", "plan.add_note",
            "plan.add_checklist", "plan.add_checklist_item", "plan.toggle_checklist_item",
            "plan.add_task", "plan.toggle_task", "plan.add_metric", "plan.archive",
            "saved.recalculate", "saved.rename", "saved.duplicate", "calendar.create_task",
            "calendar.create_reminder", "calendar.create_event", "calendar.create_financial_date",
            "calendar.update_schedule", "calendar.complete_item", "calendar.snooze_reminder",
            "settings.set_theme", "settings.set_currency", "settings.set_tax_country",
            "device.request_notification_permission"].includes(toolId) ? "REVERSIBLE_WRITE" : "READ_ONLY";
        return {
          toolCallId: call.toolCallId,
          requestId: call.toolCallId,
          name: toolId,
          toolId,
          arguments: call.arguments,
          idempotencyKey: call.toolCallId,
          requiresApproval,
          riskClass,
          reason: requiresApproval ? "This operation permanently deletes local DexCalc data and requires your confirmation." : undefined,
        };
      });
    }

    const events = await getRunEvents(context.db, runId, context.user.id);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({
      ok: true,
      threadId: run.thread_id,
      conversationId: run.thread_id,
      runId,
      interactionId: envelope.interactionId,
      status: envelope.status,
      events,
      assistant: envelope.assistant,
      toolRequests: envelope.toolRequests,
      pendingToolRequests: envelope.toolRequests,
      pendingApprovals: envelope.approval ? [toApprovalRequest(envelope.approval, runId)] : [],
      activeSkills: [],
      // The current run's assistant payload is returned once in
      // assistant/structuredResponse. Exclude that same row from messages.
      messages: await getThreadMessages(context.db, String(run.thread_id), context.user.id, runId),
      structuredResponse: envelope.assistant,
      errorCode: isRecord(run.error) && typeof run.error.code === "string" ? run.error.code : null,
      errorMessage: isRecord(run.error) && typeof run.error.message === "string" ? run.error.message : null,
      updatedAt: Date.parse(String(run.updated_at)) || Date.now(),
      approval: envelope.approval,
    });
  } catch (error) {
    if (processingLeaseToken) {
      try { await releaseAgentRunProcessing(context.db, runId, processingLeaseToken); } catch { /* lease expires automatically */ }
    }
    // Processing failures are terminal and must not leave Android polling a run
    // that can never complete. Retrieval/network failures remain retryable.
    if (processingFailed) {
      await failRunSafely(context.db, runId, context.user.id, error);
    }
    sendError(res, 502, "AGENT_STATUS_FAILED", "DexCalc Agent status could not be retrieved. Please retry.");
  }
}
