import type { VercelRequest, VercelResponse } from "@vercel/node";
import { waitUntil } from "@vercel/functions";
import { loadThreadContext } from "../../../src/server/agent-context.js";
import { loadAgentMemoryContext, setThreadIncognito } from "../../../src/server/agent-memory.js";
import {
  buildAgentAttachmentContext,
  processAgentAttachmentExtraction,
  queueAgentAttachmentExtraction,
  resolveThreadAgentAttachments,
} from "../../../src/server/agent-attachment-index.js";
import { isAgentV2EnabledForUser } from "../../../src/server/config.js";
import { inferAgentRoute } from "../../../src/server/agent-routing.js";
import { MAX_ATTACHMENT_COUNT, resolveAgentAttachments } from "../../../src/server/agent-attachments.js";
import {
  failRunSafely,
  getBody,
  getRunEvents,
  getThreadMessages,
  getOwnedRun,
  getInteractionState,
  getActiveSkillsFromState,
  toAndroidRunStatus,
  toToolRequest,
  toApprovalRequest,
  isRecord,
  type PendingAndroidTool,
  validUuid,
  handleAgentAuth,
  ensureThread,
  beginRun,
  createOpenAIResponse,
  startAgentBuild,
  processInteraction,
  successEnvelope,
  requireOpenAIConfig,
  sendError,
} from "../../../src/server/agent-runtime.js";

async function respondWithExistingRun(
  context: Awaited<ReturnType<typeof handleAgentAuth>> & {},
  res: VercelResponse,
  runId: string,
): Promise<boolean> {
  if (!context) return false;
  const run = await getOwnedRun(context.db, runId, context.user.id);
  if (!run) return false;
  const { data: threadRow } = await context.db.from("agent_threads")
    .select("id,title")
    .eq("id", String(run.thread_id))
    .eq("user_id", context.user.id)
    .maybeSingle();
  const thread = {
    id: String(run.thread_id),
    title: typeof threadRow?.title === "string" && threadRow.title.trim() ? threadRow.title : "Conversation",
  };
  const state = await getInteractionState(context.db, runId);
  const pendingCalls = Array.isArray(state?.pending_tool_calls)
    ? state.pending_tool_calls.filter(isRecord) as unknown as PendingAndroidTool[]
    : [];
  const pendingApproval = isRecord(state?.pending_approval) ? state.pending_approval : null;
  let approval: Record<string, unknown> | null = null;
  if (pendingApproval && isRecord(pendingApproval.toolCall)) {
    const call = pendingApproval.toolCall;
    approval = {
      approvalId: pendingApproval.approvalId,
      toolCallId: call.toolCallId,
      name: call.toolId,
      arguments: isRecord(call.arguments) ? call.arguments : {},
      summary: pendingApproval.summary,
    };
  }
  const response = isRecord(run.response) ? run.response : null;
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({
    ok: true,
    idempotentReplay: true,
    threadId: run.thread_id,
    conversationId: run.thread_id,
    thread,
    threadTitle: thread.title,
    runId,
    interactionId: typeof state?.provider_interaction_id === "string" ? state.provider_interaction_id : null,
    status: toAndroidRunStatus(String(run.status)),
    activeSkills: getActiveSkillsFromState(state),
    events: await getRunEvents(context.db, runId, context.user.id),
    pendingToolRequests: pendingCalls.map((call) => toToolRequest(call)),
    pendingApprovals: approval ? [toApprovalRequest(approval, runId)] : [],
    messages: await getThreadMessages(context.db, String(run.thread_id), context.user.id, runId),
    structuredResponse: response,
    assistant: response,
    toolRequests: pendingCalls.map((call) => toToolRequest(call)),
    approval,
    errorCode: isRecord(run.error) && typeof run.error.code === "string" ? run.error.code : null,
    errorMessage: isRecord(run.error) && typeof run.error.message === "string" ? run.error.message : null,
    updatedAt: Date.parse(String(run.updated_at)) || Date.now(),
  });
  return true;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }

  const context = await handleAgentAuth(req, res);
  if (!context) return;
  const agentV2Enabled = isAgentV2EnabledForUser(context.user.id);
  if (!requireOpenAIConfig(res)) return;

  const body = getBody(req);
  const rawMessage = typeof body.prompt === "string" ? body.prompt : body.message;
  const message = typeof rawMessage === "string" ? rawMessage.trim() : "";
  const rawAttachmentIds = body.attachmentIds === undefined ? [] : body.attachmentIds;
  if (!Array.isArray(rawAttachmentIds)
    || rawAttachmentIds.length > MAX_ATTACHMENT_COUNT
    || rawAttachmentIds.some((id) => !validUuid(id))) {
    sendError(res, 400, "INVALID_ATTACHMENT_IDS", "attachmentIds must contain up to 8 valid attachment UUIDs.");
    return;
  }
  const attachmentIds = [...new Set(rawAttachmentIds as string[])];
  if ((!message && attachmentIds.length === 0) || message.length > 8000) {
    sendError(res, 400, "INVALID_MESSAGE", "A message or at least one uploaded attachment is required.");
    return;
  }

  if (body.incognito !== undefined && typeof body.incognito !== "boolean") {
    sendError(res, 400, "INVALID_INCOGNITO_REQUEST", "incognito must be a boolean.");
    return;
  }

  const rawClientMessageId = body.clientMessageId
    ?? (typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"] : null);
  const clientMessageId = typeof rawClientMessageId === "string" ? rawClientMessageId.trim() : null;
  if (rawClientMessageId !== null && (!clientMessageId || !validUuid(clientMessageId))) {
    sendError(res, 400, "INVALID_CLIENT_MESSAGE_ID", "clientMessageId must be a UUID generated once for this user submission.");
    return;
  }

  let runId: string | null = null;
  try {
    // Atomic beginRun validates that an idempotency key is bound to this exact
    // thread, message and attachment set before replaying an existing run.
    const threadIdInput = body.conversationId ?? body.threadId ?? null;
    const thread = await ensureThread(context.db, context.user.id, threadIdInput, message);
    if (!thread) {
      sendError(res, 404, "THREAD_NOT_FOUND", "The requested conversation was not found.");
      return;
    }

    // Apply incognito before the first model call, including for a new thread.
    if (typeof body.incognito === "boolean") {
      await setThreadIncognito(context.db, {
        userId: context.user.id,
        threadId: thread.id,
        incognito: body.incognito,
      });
    }

    const attachments = await resolveAgentAttachments(context.db, {
      userId: context.user.id,
      threadId: thread.id,
      attachmentIds,
    });

    const begun = await beginRun({
      db: context.db,
      userId: context.user.id,
      threadId: thread.id,
      message,
      clientMessageId: clientMessageId ?? undefined,
      attachments: attachments.map(({ id, fileName, contentType, byteSize }) => ({
        id, fileName, contentType, byteSize,
      })),
    });
    runId = begun.runId;
    if (!begun.created) {
      await respondWithExistingRun(context, res, begun.runId);
      return;
    }

    const requestedRoute = inferAgentRoute({
      message,
      hasAttachments: attachments.length > 0,
    });
    if (agentV2Enabled && requestedRoute.route === "build") {
      await startAgentBuild({
        db: context.db,
        userId: context.user.id,
        threadId: thread.id,
        runId: begun.runId,
        message,
        clientContext: body.clientContext,
      });
      const envelope = successEnvelope(thread.id, begun.runId, {
        status: "running",
        interactionId: null,
        events: [{ type: "build_started", label: "The project file plan is ready." }],
        assistant: null,
        toolRequests: [],
        approval: null,
      });
      envelope.thread = { id: thread.id, title: thread.title };
      envelope.threadTitle = thread.title;
      envelope.activeSkills = getActiveSkillsFromState(await getInteractionState(context.db, begun.runId));
      envelope.events = await getRunEvents(context.db, begun.runId, context.user.id);
      envelope.messages = await getThreadMessages(context.db, thread.id, context.user.id, begun.runId);
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json(envelope);
      return;
    }

    const threadFiles = agentV2Enabled
      ? await resolveThreadAgentAttachments(context.db, { userId: context.user.id, threadId: thread.id })
      : [];
    // Backfill files created before Phase 3. The extraction job is persisted
    // before its promise is handed to Vercel's post-response lifecycle.
    for (const file of threadFiles.filter((item) => item.extractionStatus === "pending")) {
      const queued = await queueAgentAttachmentExtraction(context.db, {
        attachmentId: file.id,
        userId: context.user.id,
      });
      if (queued) {
        waitUntil(processAgentAttachmentExtraction(context.db, {
          attachmentId: file.id,
          userId: context.user.id,
        }));
      }
    }
    const memoryContext = agentV2Enabled
      ? await loadAgentMemoryContext(context.db, {
          userId: context.user.id,
          threadId: thread.id,
          query: message,
        })
      : null;
    const threadContext = agentV2Enabled
      ? await loadThreadContext(context.db, context.user.id, thread.id, begun.runId)
      : null;
    const attachmentContext = agentV2Enabled
      ? await buildAgentAttachmentContext(context.db, {
          userId: context.user.id,
          threadId: thread.id,
          query: message,
        })
      : null;
    const conversationInput = [
      ...(memoryContext?.input ?? []),
      ...(threadContext?.input ?? []),
      ...(attachmentContext?.input ?? []),
    ];
    // Once extraction is ready, pass only retrieved chunks and a manifest.
    // Until then, preserve the existing native-file route as a safe fallback.
    const nativeAttachments = agentV2Enabled
      ? threadFiles.filter((item) => item.extractionStatus !== "ready")
      : attachments;

    const interaction = await createOpenAIResponse({
      message,
      attachments: nativeAttachments,
      attachmentContextPresent: agentV2Enabled && threadFiles.length > 0,
      clientContext: body.clientContext,
      conversationInput: conversationInput.length ? conversationInput : undefined,
      conversationContextStats: threadContext ? {
        estimatedTokens: threadContext.estimatedTokens,
        recentMessageCount: threadContext.recentMessageIds.length,
        attachmentManifestCount: attachmentContext?.manifestCount ?? 0,
        retrievedAttachmentChunkCount: attachmentContext?.retrievedChunkCount ?? 0,
        readyAttachmentCount: threadFiles.filter((item) => item.extractionStatus === "ready").length,
        memoryCount: memoryContext?.memoryCount ?? 0,
      } : attachmentContext ? {
        estimatedTokens: 0,
        recentMessageCount: 0,
        attachmentManifestCount: attachmentContext.manifestCount,
        retrievedAttachmentChunkCount: attachmentContext.retrievedChunkCount,
        readyAttachmentCount: threadFiles.filter((item) => item.extractionStatus === "ready").length,
        memoryCount: memoryContext?.memoryCount ?? 0,
      } : memoryContext ? {
        estimatedTokens: 0,
        recentMessageCount: 0,
        attachmentManifestCount: 0,
        retrievedAttachmentChunkCount: 0,
        memoryCount: memoryContext.memoryCount,
      } : undefined,
      usageContext: {
        db: context.db,
        runId,
        userId: context.user.id,
        component: "primary",
      },
    });

    const result = await processInteraction({
      db: context.db,
      interaction,
      runId,
      threadId: thread.id,
      userId: context.user.id,
      clientContext: body.clientContext,
      usageComponent: "primary",
    });

    res.setHeader("Cache-Control", "private, no-store");
    const envelope = successEnvelope(thread.id, runId, result);
    envelope.thread = { id: thread.id, title: thread.title };
    envelope.threadTitle = thread.title;
    const routeState = await getInteractionState(context.db, runId);
    envelope.activeSkills = getActiveSkillsFromState(routeState);
    envelope.events = await getRunEvents(context.db, runId, context.user.id);
    // The current run's structured assistant answer is carried once in
    // structuredResponse/assistant; do not include the same assistant row again.
    envelope.messages = await getThreadMessages(context.db, thread.id, context.user.id, runId);
    res.status(200).json(envelope);
  } catch (error) {
    if (runId) await failRunSafely(context.db, runId, context.user.id, error);
    const code = error instanceof Error ? error.message : "AGENT_START_FAILED";
    const idempotencyConflict = code === "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST";
    const status = idempotencyConflict
      || code === "ATTACHMENT_NOT_READY_OR_NOT_OWNED"
      || code === "ATTACHMENT_NOT_FOUND"
      ? 409 : code.startsWith("ATTACHMENT_") ? 400 : 502;
    sendError(res, status, code, idempotencyConflict
      ? "This clientMessageId was already used for a different submission. Generate a new UUID for every new message, and reuse an ID only when retrying that same submission."
      : status === 409
        ? "One or more attachments are not uploaded, ready, or owned by this conversation."
        : "DexCalc Agent could not start this request. Please try again.");
  }
}
