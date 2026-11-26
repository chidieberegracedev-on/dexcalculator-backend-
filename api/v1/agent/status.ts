import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomUUID } from "node:crypto";
import {
  getOpenAIResponse,
  getInteractionState,
  getActiveSkillsFromState,
  getOwnedRun,
  getRunEvents,
  getThreadMessages,
  getThreadHistoryPage,
  handleAgentAuth,
  toAndroidRunStatus,
  toApprovalRequest,
  isRecord,
  processInteraction,
  processNextAgentBuildStep,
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

  // Thread re-entry uses this endpoint to reconcile the local cache with the
  // canonical server history. Keep run polling on the existing ?runId= form.
  if (!validUuid(runId)) {
    const rawThreadId = req.query.threadId;
    const threadId = Array.isArray(rawThreadId) ? rawThreadId[0] : rawThreadId;
    if (!validUuid(threadId)) {
      sendError(res, 400, "INVALID_STATUS_REQUEST", "Provide either a valid runId or threadId query parameter.");
      return;
    }

    const rawLimit = req.query.limit;
    const limitText = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;
    const limit = limitText === undefined ? 50 : Number(limitText);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      sendError(res, 400, "INVALID_HISTORY_LIMIT", "limit must be an integer between 1 and 100.");
      return;
    }

    const rawBeforeCreatedAt = req.query.beforeCreatedAt;
    const beforeCreatedAt = Array.isArray(rawBeforeCreatedAt) ? rawBeforeCreatedAt[0] : rawBeforeCreatedAt;
    const rawBeforeId = req.query.beforeId;
    const beforeId = Array.isArray(rawBeforeId) ? rawBeforeId[0] : rawBeforeId;
    if ((beforeCreatedAt === undefined) !== (beforeId === undefined)
      || (beforeCreatedAt !== undefined && (typeof beforeCreatedAt !== "string"
        || !Number.isFinite(Date.parse(beforeCreatedAt)) || !validUuid(beforeId)))) {
      sendError(res, 400, "INVALID_HISTORY_CURSOR", "Provide both a valid beforeCreatedAt timestamp and beforeId UUID.");
      return;
    }

    try {
      const { data: thread, error: threadError } = await context.db.from("agent_threads")
        .select("id,title,created_at,updated_at")
        .eq("id", threadId)
        .eq("user_id", context.user.id)
        .maybeSingle();
      if (threadError) throw new Error("THREAD_HISTORY_LOOKUP_FAILED");
      if (!thread) {
        sendError(res, 404, "THREAD_NOT_FOUND", "The requested conversation was not found.");
        return;
      }

      const page = await getThreadHistoryPage(
        context.db,
        threadId,
        context.user.id,
        {
          limit,
          before: beforeCreatedAt && beforeId
            ? { createdAt: new Date(beforeCreatedAt).toISOString(), id: beforeId }
            : null,
        },
      );

      let activeRuns: Array<Record<string, unknown>> = [];
      if (!beforeCreatedAt) {
        const { data: runs, error: runsError } = await context.db.from("agent_runs")
          .select("id,status,started_at,updated_at")
          .eq("thread_id", threadId)
          .eq("user_id", context.user.id)
          .in("status", ["planning", "running", "awaiting_tool", "awaiting_approval"])
          .order("updated_at", { ascending: false })
          .limit(5);
        if (runsError) throw new Error("THREAD_ACTIVE_RUNS_LOOKUP_FAILED");
        activeRuns = (runs ?? []).map((run) => ({
          runId: String(run.id),
          status: String(run.status),
          startedAt: run.started_at,
          updatedAt: run.updated_at,
        }));
      }

      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        ok: true,
        mode: "thread_history",
        thread: {
          id: String(thread.id),
          title: typeof thread.title === "string" ? thread.title : "Conversation",
          createdAt: thread.created_at,
          updatedAt: thread.updated_at,
        },
        threadId,
        messages: page.messages,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        activeRuns,
        serverTime: new Date().toISOString(),
      });
    } catch {
      sendError(res, 502, "THREAD_HISTORY_FAILED", "DexCalc could not refresh this conversation. Your local messages have been kept.");
    }
    return;
  }

  let processingLeaseToken: string | null = null;
  let processingFailed = false;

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

    if (run.status === "running") {
      const state = await getInteractionState(context.db, runId);
      const providerState = isRecord(state?.provider_state) ? state.provider_state : {};
      const buildJob = isRecord(providerState.buildJob) ? providerState.buildJob : null;

      if (buildJob && ["planning", "building", "finalizing"].includes(String(buildJob.phase))) {
        if (buildJob.phase === "building") {
          const leaseToken = randomUUID();
          const claimed = await claimAgentRunProcessing(context.db, runId, leaseToken, 45);
          if (claimed) {
            processingLeaseToken = leaseToken;
            try {
              await processNextAgentBuildStep({
                db: context.db,
                runId,
                threadId: String(run.thread_id),
                userId: context.user.id,
              });
              await releaseAgentRunProcessing(context.db, runId, leaseToken);
              processingLeaseToken = null;
            } catch (error) {
              processingFailed = true;
              await releaseAgentRunProcessing(context.db, runId, leaseToken);
              processingLeaseToken = null;
              throw error;
            }
          }
        }
        const refreshedRun = await getOwnedRun(context.db, runId, context.user.id);
        envelope = {
          status: toAndroidRunStatus(String(refreshedRun?.status ?? run.status)),
          interactionId: null,
          events: [],
          assistant: isRecord(refreshedRun?.response) ? refreshedRun.response : null,
          toolRequests: [],
          approval: null,
        };
      } else {
        if (typeof state?.provider_interaction_id !== "string") {
          processingFailed = true;
          throw new Error("AGENT_PROVIDER_RESPONSE_ID_MISSING");
        }

        const providerResponseId = state.provider_interaction_id;
      const usageComponent = isRecord(state.provider_state)
        && typeof state.provider_state.usageComponent === "string"
        ? state.provider_state.usageComponent : "primary";
      const response = await getOpenAIResponse(providerResponseId, {
        db: context.db,
        runId,
        userId: context.user.id,
        component: usageComponent,
      });
      const providerStatus = typeof response.status === "string" ? response.status : "in_progress";

      // Background Responses are retrieved while queued/in_progress, but must
      // not be processed until terminal. This prevents every Android status
      // poll from re-running the same OpenAI interaction.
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
        const claimed = await claimAgentRunProcessing(context.db, runId, leaseToken, 45);
        if (!claimed) {
          envelope = {
            status: "running",
            interactionId: providerResponseId,
            events: [],
            assistant: null,
            toolRequests: [],
            approval: null,
          };
        } else {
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
            await releaseAgentRunProcessing(context.db, runId, leaseToken);
            processingLeaseToken = null;
            throw error;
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
          reason: requiresApproval
            ? "This operation permanently deletes local DexCalc data and requires your confirmation."
            : undefined,
        };
      });
    }

    const events = await getRunEvents(context.db, runId, context.user.id);
    const routeState = await getInteractionState(context.db, runId);
    const activeSkills = getActiveSkillsFromState(routeState);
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
      activeSkills,
      // The current run's assistant payload is returned once in
      // assistant/structuredResponse. Do not include the same assistant row twice.
      messages: await getThreadMessages(context.db, String(run.thread_id), context.user.id, runId),
      structuredResponse: envelope.assistant,
      errorCode: isRecord(run.error) && typeof run.error.code === "string" ? run.error.code : null,
      errorMessage: isRecord(run.error) && typeof run.error.message === "string" ? run.error.message : null,
      updatedAt: Date.parse(String(run.updated_at)) || Date.now(),
      approval: envelope.approval,
    });
  } catch (error) {
    if (processingLeaseToken) {
      try {
        await releaseAgentRunProcessing(context.db, runId, processingLeaseToken);
      } catch {
        // The lease is time-bounded and will expire automatically.
      }
    }
    if (processingFailed) {
      await failRunSafely(context.db, runId, context.user.id, error);
    }
    sendError(res, 502, "AGENT_STATUS_FAILED", "DexCalc Agent status could not be retrieved. Please retry.");
  }
}
