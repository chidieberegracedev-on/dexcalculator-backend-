import { randomUUID } from "node:crypto";
import { resolveIdempotentSubmissionThreadId } from "../../../src/server/agent-idempotency.js";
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
import { couldBeArtifactFollowUp, findRecentArtifactSummary, isArtifactEditRequest, isExplicitArtifactEditIntent, loadEditableArtifact, splitArtifactReferences } from "../../../src/server/agent-artifact-edit.js";
import { MAX_ATTACHMENT_COUNT, resolveAgentAttachments, shouldSendOriginalAgentAttachmentToModel } from "../../../src/server/agent-attachments.js";
import { linkLibraryUploadsToThread, resolveAttachmentReferences } from "../../../src/server/agent-uploads.js";
import {
  failRunSafely,
  failStaleAgentRunsForThread,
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
  classifyArtifactIntent,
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
  const messageDb = context.db as any;
  const { data: assistantMessage } = await messageDb.from("agent_messages")
    .select("id,seq,status").eq("run_id", runId).eq("user_id", context.user.id)
    .eq("role", "assistant").eq("is_hidden", false)
    .order("seq", { ascending: true }).limit(1).maybeSingle();
  const { data: userMessage } = await messageDb.from("agent_messages")
    .select("id,seq,client_message_id").eq("run_id", runId).eq("user_id", context.user.id)
    .eq("role", "user").order("seq", { ascending: true }).limit(1).maybeSingle();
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
    messageId: typeof assistantMessage?.id === "string" ? assistantMessage.id : null,
    assistantMessageId: typeof assistantMessage?.id === "string" ? assistantMessage.id : null,
    assistantSeq: typeof assistantMessage?.seq === "number" ? assistantMessage.seq : null,
    assistantMessageStatus: typeof assistantMessage?.status === "string" ? assistantMessage.status : null,
    userMessageId: typeof userMessage?.id === "string" ? userMessage.id : null,
    userSeq: typeof userMessage?.seq === "number" ? userMessage.seq : null,
    clientMessageId: typeof userMessage?.client_message_id === "string" ? userMessage.client_message_id : null,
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
  const body = getBody(req);

  // Message actions share this existing route to stay within the Vercel Hobby
  // 12-function deployment cap. Copy, share and TTS remain Android-only.
  if (body.action === "feedback") {
    if (!validUuid(body.messageId)) {
      sendError(res, 400, "MESSAGE_ID_INVALID", "A valid assistant messageId is required.");
      return;
    }
    const rating = body.rating;
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : null;
    if (rating !== "up" && rating !== "down" && rating !== null) {
      sendError(res, 400, "FEEDBACK_RATING_INVALID", "rating must be up, down or null.");
      return;
    }
    const messageDb = context.db as any;
    const { data: assistant, error: messageError } = await messageDb.from("agent_messages")
      .select("id,role,is_hidden").eq("id", body.messageId)
      .eq("user_id", context.user.id).maybeSingle();
    if (messageError) {
      sendError(res, 502, "FEEDBACK_MESSAGE_LOOKUP_FAILED", "DexCalc could not verify this response.");
      return;
    }
    if (!assistant || assistant.role !== "assistant" || assistant.is_hidden === true) {
      sendError(res, 404, "MESSAGE_NOT_FOUND", "This response is no longer available.");
      return;
    }
    if (rating === null) {
      const { error } = await messageDb.from("agent_message_feedback").delete()
        .eq("message_id", body.messageId).eq("user_id", context.user.id);
      if (error) {
        sendError(res, 502, "FEEDBACK_CLEAR_FAILED", "DexCalc could not clear this feedback.");
        return;
      }
    } else {
      const { error } = await messageDb.from("agent_message_feedback").upsert({
        message_id: body.messageId, user_id: context.user.id, rating, reason,
        updated_at: new Date().toISOString(),
      }, { onConflict: "message_id,user_id" });
      if (error) {
        sendError(res, 502, "FEEDBACK_SAVE_FAILED", "DexCalc could not save this feedback.");
        return;
      }
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({ ok: true, messageId: body.messageId, rating });
    return;
  }

  if (body.action === "regenerate" && body.regenerateMessageId === undefined) {
    body.regenerateMessageId = body.messageId;
  }

  const agentV2Enabled = isAgentV2EnabledForUser(context.user.id);
  if (!requireOpenAIConfig(res)) return;

  const rawMessage = typeof body.prompt === "string" ? body.prompt : body.message;
  let message = typeof rawMessage === "string" ? rawMessage.trim() : "";
  let rawAttachmentIds: unknown = body.attachmentIds === undefined ? [] : body.attachmentIds;
  let libraryUploadIds: string[] = [];
  let regenerationParentMessageId: string | null = null;
  let threadIdInputOverride: string | null = null;

  if (body.regenerateMessageId !== undefined) {
    if (!validUuid(body.regenerateMessageId)) {
      sendError(res, 400, "REGENERATE_MESSAGE_ID_INVALID", "A valid assistant messageId is required.");
      return;
    }
    const messageDb = context.db as any;
    const { data: previousAssistant, error: previousError } = await messageDb.from("agent_messages")
      .select("id,run_id,thread_id").eq("id", body.regenerateMessageId)
      .eq("user_id", context.user.id).eq("role", "assistant")
      .eq("is_hidden", false).maybeSingle();
    if (previousError) {
      sendError(res, 502, "REGENERATE_LOOKUP_FAILED", "DexCalc could not load the response to retry.");
      return;
    }
    if (!previousAssistant) {
      sendError(res, 404, "MESSAGE_NOT_FOUND", "This response is no longer available to retry.");
      return;
    }
    const { data: originalUser, error: originalError } = await messageDb.from("agent_messages")
      .select("content").eq("run_id", previousAssistant.run_id)
      .eq("thread_id", previousAssistant.thread_id).eq("user_id", context.user.id)
      .eq("role", "user").eq("is_hidden", false)
      .order("seq", { ascending: true }).limit(1).maybeSingle();
    if (originalError || !originalUser || !isRecord(originalUser.content)) {
      sendError(res, 409, "REGENERATE_SOURCE_UNAVAILABLE", "The original question is no longer available to retry.");
      return;
    }
    const originalContent = originalUser.content;
    message = typeof originalContent.text === "string" ? originalContent.text : "";
    const originalAttachments: unknown[] = Array.isArray(originalContent.attachments)
      ? originalContent.attachments : [];
    rawAttachmentIds = originalAttachments.map((item: unknown) =>
      isRecord(item) && typeof item.id === "string" ? item.id : null,
    ).filter((id: string | null): id is string => id !== null);
    regenerationParentMessageId = String(previousAssistant.id);
    threadIdInputOverride = String(previousAssistant.thread_id);
  }

  if (!Array.isArray(rawAttachmentIds)
    || rawAttachmentIds.length > MAX_ATTACHMENT_COUNT
    || rawAttachmentIds.some((id) => !validUuid(id))) {
    sendError(res, 400, "INVALID_ATTACHMENT_IDS", "attachmentIds must contain up to 8 valid attachment UUIDs.");
    return;
  }
  let legacyAttachmentIds = [...new Set(rawAttachmentIds as string[])];

  if (regenerationParentMessageId === null && body.attachments !== undefined) {
    if (!Array.isArray(body.attachments) || body.attachments.length > MAX_ATTACHMENT_COUNT) {
      sendError(res, 400, "INVALID_UPLOAD_REFERENCES", "attachments must contain up to 8 upload references.");
      return;
    }
    const parsedUploadIds = body.attachments.map((item: unknown) => {
      if (typeof item === "string") return validUuid(item) ? item : null;
      if (!isRecord(item)) return null;
      const id = typeof item.uploadId === "string" ? item.uploadId : item.id;
      return validUuid(id) ? id : null;
    });
    if (parsedUploadIds.some((id: string | null) => id === null)) {
      sendError(res, 400, "INVALID_UPLOAD_REFERENCES", "Each attachment must contain a valid uploadId.");
      return;
    }
    libraryUploadIds = [...new Set(parsedUploadIds as string[])];
  }
  const requestedCount = new Set([...legacyAttachmentIds, ...libraryUploadIds]).size;
  if (requestedCount > MAX_ATTACHMENT_COUNT) {
    sendError(res, 400, "TOO_MANY_ATTACHMENTS", "A message can include up to 8 attachments.");
    return;
  }
  if ((!message && requestedCount === 0) || message.length > 8000) {
    sendError(res, 400, "INVALID_MESSAGE", "A message or at least one uploaded attachment is required.");
    return;
  }
  if (body.incognito !== undefined && typeof body.incognito !== "boolean") {
    sendError(res, 400, "INVALID_INCOGNITO_REQUEST", "incognito must be a boolean.");
    return;
  }

  const rawClientMessageId = body.clientMessageId
    ?? (regenerationParentMessageId ? randomUUID()
      : typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"] : null);
  const clientMessageId = typeof rawClientMessageId === "string" ? rawClientMessageId.trim() : null;
  if (rawClientMessageId !== null && (!clientMessageId || !validUuid(clientMessageId))) {
    sendError(res, 400, "INVALID_CLIENT_MESSAGE_ID", "clientMessageId must be a UUID generated once for this user submission.");
    return;
  }
  if (regenerationParentMessageId === null && !clientMessageId) {
    sendError(res, 400, "CLIENT_MESSAGE_ID_REQUIRED", "Send a UUID clientMessageId with each new user message and reuse it only for retries.");
    return;
  }

  let runId: string | null = null;
  try {
    // Atomic beginRun validates that an idempotency key is bound to this exact
    // thread, message and attachment set before replaying an existing run.
    const requestedThreadValue = threadIdInputOverride ?? body.conversationId ?? body.threadId ?? null;
    const requestedThreadId = typeof requestedThreadValue === "string" ? requestedThreadValue : null;

    // Resolve an idempotent retry to its original thread BEFORE ensureThread.
    // Otherwise a retry with a lost/omitted threadId can create a second thread
    // and then fail because the same clientMessageId is bound to the first one.
    let existingSubmissionThreadId: string | null = null;
    if (clientMessageId && regenerationParentMessageId === null) {
      const { data: priorSubmission, error: priorSubmissionError } = await (context.db as any)
        .from("agent_messages")
        .select("thread_id")
        .eq("user_id", context.user.id)
        .eq("role", "user")
        .eq("client_message_id", clientMessageId)
        .maybeSingle();
      if (priorSubmissionError) throw new Error("IDEMPOTENCY_LOOKUP_FAILED");
      existingSubmissionThreadId = typeof priorSubmission?.thread_id === "string"
        ? priorSubmission.thread_id
        : null;
    }

    let threadIdInput: string | null;
    try {
      threadIdInput = resolveIdempotentSubmissionThreadId(
        existingSubmissionThreadId,
        requestedThreadId,
      );
    } catch {
      sendError(res, 409, "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST",
        "This clientMessageId is already tied to another conversation. Generate a new UUID for a new message.");
      return;
    }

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

    // A generated file attached via "Ask AI to change this" / "From library" is an ARTIFACT id, not an upload.
    const artifactSplit = await splitArtifactReferences(context.db, {
      userId: context.user.id,
      ids: [...legacyAttachmentIds, ...libraryUploadIds],
    });
    const referencedArtifactId = artifactSplit.artifactIds[0] ?? null;
    if (artifactSplit.artifactIds.length > 0) {
      legacyAttachmentIds = legacyAttachmentIds.filter((id) => !artifactSplit.artifactIds.includes(id));
      libraryUploadIds = libraryUploadIds.filter((id) => !artifactSplit.artifactIds.includes(id));
    }

    // Compatibility bridge: if an Android client still puts a Library
    // uploadId in attachmentIds, resolve it to the owning account's ready
    // uploads row and link it to this conversation. Real attachment IDs stay
    // conversation-scoped and continue down the existing resolver path.
    if (legacyAttachmentIds.length > 0) {
      const normalizedRefs = await resolveAttachmentReferences(context.db, {
        userId: context.user.id,
        threadId: thread.id,
        ids: legacyAttachmentIds,
      });
      legacyAttachmentIds = normalizedRefs.attachmentIds;
      libraryUploadIds = [...new Set([...libraryUploadIds, ...normalizedRefs.uploadIds])];
    }
    const libraryLinks = libraryUploadIds.length
      ? await linkLibraryUploadsToThread(context.db, {
          userId: context.user.id,
          threadId: thread.id,
          uploadIds: libraryUploadIds,
        })
      : [];
    const attachmentIds = [...new Set([...legacyAttachmentIds, ...libraryLinks.map((link) => link.id)])];
    if (attachmentIds.length > MAX_ATTACHMENT_COUNT) {
      sendError(res, 400, "TOO_MANY_ATTACHMENTS", "A message can include up to 8 attachments.");
      return;
    }
    const uploadIdByAttachmentId = new Map(libraryLinks.map((link) => [link.id, link.uploadId]));
    const attachments = await resolveAgentAttachments(context.db, {
      userId: context.user.id,
      threadId: thread.id,
      attachmentIds,
    });

    // Recover abandoned runs on the next new request for this thread.
    // A clientMessageId replay must not fail its own still-running submission.
    if (!existingSubmissionThreadId) {
      await failStaleAgentRunsForThread(context.db, context.user.id, thread.id);
    }

    const begun = await beginRun({
      db: context.db,
      userId: context.user.id,
      threadId: thread.id,
      message,
      clientMessageId: clientMessageId ?? undefined,
      attachments: attachments.map(({ id, fileName, contentType, byteSize }) => ({
        id, fileName, contentType, byteSize,
        uploadId: uploadIdByAttachmentId.get(id) ?? null,
      })),
      hiddenUserMessage: regenerationParentMessageId !== null,
      parentMessageId: regenerationParentMessageId,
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
    // "Change it / add a dark theme": revise the newest artifact of this conversation as a new version
    // instead of letting the chat model claim it edited a file it never rewrote.
    let wantsEdit = referencedArtifactId
      ? isExplicitArtifactEditIntent(message)
      : isArtifactEditRequest(message);
    // Keywords miss natural phrasing ("no, it is still the old one"). When the chat has a file and the keywords
    // did not decide, a small model call decides; any failure keeps the keyword answer.
    if (agentV2Enabled && !wantsEdit && !referencedArtifactId && requestedRoute.route !== "build"
      && attachments.length === 0 && couldBeArtifactFollowUp(message)) {
      const recent = await findRecentArtifactSummary(context.db, { userId: context.user.id, threadId: thread.id });
      if (recent) {
        wantsEdit = (await classifyArtifactIntent({ message, artifact: recent })) === "edit";
      }
    }
    const editBase = agentV2Enabled && requestedRoute.route !== "build" && attachments.length === 0 && wantsEdit
      ? await loadEditableArtifact(context.db, {
        userId: context.user.id,
        threadId: thread.id,
        ...(referencedArtifactId ? { artifactId: referencedArtifactId } : {}),
      })
      : null;
    if (agentV2Enabled && (requestedRoute.route === "build" || editBase)) {
      await startAgentBuild({
        db: context.db,
        userId: context.user.id,
        threadId: thread.id,
        runId: begun.runId,
        message,
        clientContext: body.clientContext,
        ...(editBase ? { base: editBase } : {}),
      });
      const envelope = successEnvelope(thread.id, begun.runId, {
        status: "running",
        interactionId: null,
        events: [{ type: "build_started", label: "The project file plan is ready." }],
        assistant: null,
        toolRequests: [],
        approval: null,
      });
      envelope.userMessageId = begun.userMessageId;
      envelope.userSeq = begun.userSeq;
      envelope.assistantMessageId = begun.assistantMessageId;
      envelope.assistantSeq = begun.assistantSeq;
      envelope.assistantMessageStatus = "running";
      envelope.messageId = begun.assistantMessageId;
      envelope.clientMessageId = clientMessageId;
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
      ? threadFiles.filter((item) => shouldSendOriginalAgentAttachmentToModel(item))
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
      moneyDb: context.moneyDb,
      interaction,
      runId,
      threadId: thread.id,
      userId: context.user.id,
      clientContext: body.clientContext,
      usageComponent: "primary",
    });

    res.setHeader("Cache-Control", "private, no-store");
    const envelope = successEnvelope(thread.id, runId, result);
    envelope.userMessageId = begun.userMessageId;
    envelope.userSeq = begun.userSeq;
    envelope.assistantMessageId = begun.assistantMessageId;
    envelope.assistantSeq = begun.assistantSeq;
    envelope.clientMessageId = clientMessageId;
    envelope.thread = { id: thread.id, title: thread.title };
    envelope.threadTitle = thread.title;
    const routeState = await getInteractionState(context.db, runId);
    envelope.activeSkills = getActiveSkillsFromState(routeState);
    envelope.events = await getRunEvents(context.db, runId, context.user.id);
    // The current run's structured assistant answer is carried once in
    // structuredResponse/assistant; do not include the same assistant row again.
    envelope.messages = await getThreadMessages(context.db, thread.id, context.user.id, runId);
    const messageDb = context.db as any;
    const { data: assistantMessage } = await messageDb.from("agent_messages")
      .select("id,seq,status").eq("run_id", runId).eq("user_id", context.user.id)
      .eq("role", "assistant").eq("is_hidden", false)
      .order("seq", { ascending: true }).limit(1).maybeSingle();
    envelope.messageId = typeof assistantMessage?.id === "string" ? assistantMessage.id : null;
    envelope.assistantMessageId = typeof assistantMessage?.id === "string" ? assistantMessage.id : begun.assistantMessageId;
    envelope.assistantSeq = typeof assistantMessage?.seq === "number" ? assistantMessage.seq : begun.assistantSeq;
    envelope.assistantMessageStatus = typeof assistantMessage?.status === "string" ? assistantMessage.status : "running";
    envelope.userMessageId = begun.userMessageId;
    envelope.userSeq = begun.userSeq;
    envelope.clientMessageId = clientMessageId;
    res.status(200).json(envelope);
  } catch (error) {
    if (runId) await failRunSafely(context.db, runId, context.user.id, error);
    const code = error instanceof Error ? error.message : "AGENT_START_FAILED";
    const idempotencyConflict = code.includes("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST");
    const runInProgress = code.includes("RUN_IN_PROGRESS");
    const attachmentConflict = code.includes("ATTACHMENT_NOT_READY_OR_NOT_OWNED")
      || code.includes("ATTACHMENT_NOT_FOUND")
      || code.includes("UPLOAD_NOT_FOUND_OR_NOT_OWNED");
    const status = idempotencyConflict || runInProgress || attachmentConflict
      ? 409
      : code.includes("TOO_MANY_ATTACHMENTS") || code.includes("UPLOAD_TYPE_NOT_ALLOWED") || code.includes("UPLOAD_SIZE_INVALID")
        ? 400
        : 502;
    sendError(res, status,
      idempotencyConflict ? "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST"
        : runInProgress ? "RUN_IN_PROGRESS" : code,
      idempotencyConflict
      ? "This clientMessageId was already used for a different submission. Generate a new UUID for every new message, and reuse an ID only when retrying that same submission."
      : runInProgress
        ? "This conversation already has an active run. Wait for it to finish before sending another message."
      : attachmentConflict
        ? "One or more attachments are not available to this account or conversation."
        : status === 400
          ? "This message contains an unsupported attachment or too many files."
          : "DexCalc Agent could not start this request. Please try again.");
  }
}
