import type { VercelRequest, VercelResponse } from "@vercel/node";
import { waitUntil } from "@vercel/functions";
import {
  createLibraryUpload,
  completeLibraryUpload,
  getLibraryUpload,
  listLibraryUploads,
  normalizeUploadHash,
  softDeleteLibraryUpload,
} from "../../../src/server/agent-uploads.js";
import { randomUUID } from "node:crypto";
import {
  getAgentHistoryProjects,
  getAgentHistoryThreadsPage,
  mutateAgentHistory,
  searchAgentHistory,
} from "../../../src/server/agent-history.js";
import {
  getOpenAIResponse,
  getInteractionState,
  getActiveSkillsFromState,
  getOwnedRun,
  getRunEvents,
  getThreadMessages,
  getThreadMessagesAfterSeq,
  getThreadHistoryPage,
  renameAgentThread,
  softDeleteAgentThread,
  searchAgentThreads,
  handleAgentAuth,
  toAndroidRunStatus,
  toApprovalRequest,
  isRecord,
  processInteraction,
  processNextAgentBuildStep,
  scheduleAgentBuildRetry,
  claimAgentRunProcessing,
  releaseAgentRunProcessing,
  failRunSafely,
  getBody,
  sendError,
  validUuid,
} from "../../../src/server/agent-runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!["GET", "POST", "DELETE"].includes(req.method ?? "")) {
    res.setHeader("Allow", "GET, POST, DELETE");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET, POST or DELETE.");
    return;
  }

  const context = await handleAgentAuth(req, res);
  if (!context) return;

  // The Hobby deployment permits twelve Serverless Functions. Keep the
  // account upload-library handlers multiplexed through this existing route
  // rather than adding extra function files.
  const rawResource = req.query.resource;
  const resource = Array.isArray(rawResource) ? rawResource[0] : rawResource;
  const rawUploadId = req.query.uploadId;
  const uploadId = Array.isArray(rawUploadId) ? rawUploadId[0] : rawUploadId;

  if (resource === "uploads") {
    if (req.method === "GET") {
      try {
        const rawLimit = req.query.limit;
        const limitText = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;
        const limit = limitText === undefined ? 50 : Number(limitText);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          sendError(res, 400, "UPLOAD_LIMIT_INVALID", "limit must be between 1 and 100.");
          return;
        }
        const rawKind = req.query.kind;
        const rawQuery = req.query.q;
        const rawCursor = req.query.cursor;
        const result = await listLibraryUploads(context.db, {
          userId: context.user.id,
          kind: Array.isArray(rawKind) ? rawKind[0] : rawKind,
          query: Array.isArray(rawQuery) ? rawQuery[0] : rawQuery,
          cursor: Array.isArray(rawCursor) ? rawCursor[0] : rawCursor,
          limit,
        });
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ ok: true, ...result });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UPLOAD_LIBRARY_READ_FAILED";
        sendError(res, code === "UPLOAD_CURSOR_INVALID" || code === "UPLOAD_KIND_INVALID" ? 400 : 502,
          code, "DexCalc could not load your upload library. Please retry.");
      }
      return;
    }
    if (req.method === "POST") {
      const body = getBody(req);
      if (typeof body.name !== "string" || typeof body.mime !== "string"
        || typeof body.sizeBytes !== "number"
        || (body.sha256 !== undefined && body.sha256 !== null && !normalizeUploadHash(body.sha256))) {
        sendError(res, 400, "UPLOAD_METADATA_INVALID", "Provide a file name, MIME type and byte size. SHA-256 is optional.");
        return;
      }
      try {
        const result = await createLibraryUpload(context.db, {
          userId: context.user.id,
          name: body.name,
          mime: body.mime,
          sizeBytes: body.sizeBytes,
          sha256: normalizeUploadHash(body.sha256),
        });
        res.setHeader("Cache-Control", "private, no-store");
        res.status(result.deduplicated ? 200 : 201).json({ ok: true, ...result });
      } catch (error) {
        const code = error instanceof Error ? error.message : "UPLOAD_CREATE_FAILED";
        const status = code === "UPLOAD_TYPE_NOT_ALLOWED" || code === "UPLOAD_SIZE_INVALID" ? 400
          : code === "UPLOAD_QUOTA_EXCEEDED" ? 429 : 502;
        sendError(res, status, code, status === 400
          ? "This file type or size is not supported."
          : status === 429
            ? "Your upload library is full. Delete an item before adding another."
            : "DexCalc could not prepare this upload. Please retry.");
      }
      return;
    }
    res.setHeader("Allow", "GET, POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or POST for the upload collection.");
    return;
  }

  if (resource === "upload-complete") {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST to complete an upload.");
      return;
    }
    const body = getBody(req);
    if (!validUuid(body.uploadId) || (body.sha256 !== undefined && !normalizeUploadHash(body.sha256))) {
      sendError(res, 400, "UPLOAD_COMPLETE_REQUEST_INVALID", "Provide an uploadId and an optional SHA-256 hash.");
      return;
    }
    try {
      const result = await completeLibraryUpload(context.db, {
        userId: context.user.id,
        uploadId: body.uploadId,
        sha256: normalizeUploadHash(body.sha256),
      });
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({ ok: true, ...result });
    } catch (error) {
      const code = error instanceof Error ? error.message : "UPLOAD_COMPLETE_FAILED";
      const status = code === "UPLOAD_NOT_FOUND" ? 404
        : code === "UPLOAD_EXPIRED" ? 410
        : ["UPLOAD_NOT_PENDING", "UPLOAD_OBJECT_MISSING"].includes(code) ? 409
        : code.startsWith("UPLOAD_") ? 400 : 502;
      sendError(res, status, code, "DexCalc could not verify this upload. Check the file and try again.");
    }
    return;
  }

  if (resource === "upload") {
    if (!validUuid(uploadId)) {
      sendError(res, 400, "UPLOAD_ID_INVALID", "A valid uploadId is required.");
      return;
    }
    try {
      if (req.method === "GET") {
        const upload = await getLibraryUpload(context.db, { userId: context.user.id, uploadId });
        if (!upload) {
          sendError(res, 404, "UPLOAD_NOT_FOUND", "This item is no longer in your library.");
          return;
        }
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({ ok: true, upload });
        return;
      }
      if (req.method === "DELETE") {
        const deleted = await softDeleteLibraryUpload(context.db, { userId: context.user.id, uploadId });
        if (!deleted) {
          sendError(res, 404, "UPLOAD_NOT_FOUND", "This item is no longer in your library.");
          return;
        }
        res.status(200).json({ ok: true, uploadId, deleted: true });
        return;
      }
      res.setHeader("Allow", "GET, DELETE");
      sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or DELETE for an upload item.");
    } catch (error) {
      const code = error instanceof Error ? error.message : "UPLOAD_REQUEST_FAILED";
      sendError(res, 502, code, "DexCalc could not complete this library request.");
    }
    return;
  }

  if (req.method === "POST") {
    const body = getBody(req);
    try {
      const result = await mutateAgentHistory(context.db, context.user.id, body);
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({ ok: true, ...result });
    } catch (error) {
      const code = error instanceof Error ? error.message : "HISTORY_ACTION_FAILED";
      const statusCode = code === "THREAD_NOT_FOUND" || code === "PROJECT_NOT_FOUND" ? 404
        : code === "PIN_LIMIT_REACHED" || code === "PROJECT_NAME_TAKEN" ? 409
        : code.endsWith("_INVALID") || code === "HISTORY_ACTION_INVALID" ? 400
        : 502;
      sendError(res, statusCode, code, statusCode === 400
        ? "Check the conversation-history action and its fields."
        : statusCode === 404
          ? "The requested conversation or project could not be found."
          : statusCode === 409
            ? "This action conflicts with your current pin or project limit."
            : "DexCalc could not update your conversation history. Please retry.");
    }
    return;
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or POST for agent history.");
    return;
  }

  const rawMode = req.query.mode;
  const mode = Array.isArray(rawMode) ? rawMode[0] : rawMode;
  const rawThreads = req.query.threads;
  const threadsFlag = Array.isArray(rawThreads) ? rawThreads[0] : rawThreads;

  if (mode === "projects") {
    try {
      const result = await getAgentHistoryProjects(context.db, context.user.id);
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({ ok: true, mode: "projects", ...result });
    } catch {
      sendError(res, 502, "PROJECT_LIST_FAILED", "DexCalc could not load your projects. Please retry.");
    }
    return;
  }

  if (mode === "search") {
    const rawQuery = req.query.q;
    const rawLimit = req.query.limit;
    const query = Array.isArray(rawQuery) ? rawQuery[0] : rawQuery;
    const limitText = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;
    try {
      const result = await searchAgentHistory(
        context.db,
        context.user.id,
        query,
        limitText === undefined ? undefined : limitText,
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({ ok: true, mode: "thread_search", ...result, hasMore: false, nextCursor: null });
    } catch (error) {
      const code = error instanceof Error ? error.message : "THREAD_SEARCH_FAILED";
      sendError(res, code.endsWith("_INVALID") ? 400 : 502, code,
        code.endsWith("_INVALID") ? "Enter a search term between 2 and 120 characters." : "DexCalc could not search your conversations.");
    }
    return;
  }

  if (mode === "archived" || mode === "project") {
    const rawLimit = req.query.limit;
    const limitText = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;
    const limit = limitText === undefined ? 50 : Number(limitText);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      sendError(res, 400, "INVALID_THREAD_LIMIT", "limit must be an integer between 1 and 100.");
      return;
    }

    const rawBeforeUpdatedAt = req.query.beforeUpdatedAt;
    const beforeUpdatedAt = Array.isArray(rawBeforeUpdatedAt) ? rawBeforeUpdatedAt[0] : rawBeforeUpdatedAt;
    const rawBeforeId = req.query.beforeId;
    const beforeId = Array.isArray(rawBeforeId) ? rawBeforeId[0] : rawBeforeId;
    if ((beforeUpdatedAt === undefined) !== (beforeId === undefined)
      || (beforeUpdatedAt !== undefined && (typeof beforeUpdatedAt !== "string"
        || !Number.isFinite(Date.parse(beforeUpdatedAt)) || !validUuid(beforeId)))) {
      sendError(res, 400, "INVALID_THREAD_CURSOR", "Provide both beforeUpdatedAt and beforeId for older pages.");
      return;
    }

    const rawProjectId = req.query.projectId;
    const projectId = Array.isArray(rawProjectId) ? rawProjectId[0] : rawProjectId;
    if (mode === "project" && !validUuid(projectId)) {
      sendError(res, 400, "PROJECT_ID_INVALID", "Provide a valid projectId.");
      return;
    }

    try {
      const page = await getAgentHistoryThreadsPage(context.db, context.user.id, {
        bucket: mode === "archived" ? "archived" : "project",
        projectId: mode === "project" ? projectId as string : undefined,
        limit,
        before: beforeUpdatedAt && beforeId
          ? { updatedAt: new Date(beforeUpdatedAt).toISOString(), id: beforeId as string }
          : null,
      });
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        ok: true,
        mode: mode === "archived" ? "archived_threads" : "project_threads",
        projectId: mode === "project" ? projectId : null,
        threads: page.threads,
        pinnedThreads: page.pinnedThreads,
        archivedCount: page.archivedCount,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        serverTime: new Date().toISOString(),
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "THREAD_LIST_FAILED";
      const statusCode = code === "PROJECT_NOT_FOUND" ? 404
        : code.endsWith("_INVALID") ? 400 : 502;
      sendError(res, statusCode, code, statusCode === 404
        ? "This project was not found."
        : "DexCalc could not load this conversation list. Please retry.");
    }
    return;
  }

  // Account-scoped thread discovery is required on every signed-in device.
  // Incognito and soft-deleted threads are intentionally excluded from sync.
  if (mode === "threads" || threadsFlag === "1") {
    const rawLimit = req.query.limit;
    const limitText = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;
    const limit = limitText === undefined ? 30 : Number(limitText);
    if (!Number.isInteger(limit) || limit < 1 || limit > 30) {
      sendError(res, 400, "INVALID_THREAD_LIMIT", "limit must be between 1 and 30.");
      return;
    }

    const rawBeforeUpdatedAt = req.query.beforeUpdatedAt;
    const beforeUpdatedAt = Array.isArray(rawBeforeUpdatedAt) ? rawBeforeUpdatedAt[0] : rawBeforeUpdatedAt;
    const rawBeforeId = req.query.beforeId;
    const beforeId = Array.isArray(rawBeforeId) ? rawBeforeId[0] : rawBeforeId;
    if ((beforeUpdatedAt === undefined) !== (beforeId === undefined)
      || (beforeUpdatedAt !== undefined && (typeof beforeUpdatedAt !== "string"
        || !Number.isFinite(Date.parse(beforeUpdatedAt)) || !validUuid(beforeId)))) {
      sendError(res, 400, "INVALID_THREAD_CURSOR", "Provide both beforeUpdatedAt and beforeId for older pages.");
      return;
    }

    try {
      const page = await getAgentHistoryThreadsPage(context.db, context.user.id, {
        bucket: "active",
        limit,
        before: beforeUpdatedAt && beforeId
          ? { updatedAt: new Date(beforeUpdatedAt).toISOString(), id: beforeId }
          : null,
      });
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        ok: true,
        mode: "thread_list",
        threads: page.threads,
        pinnedThreads: page.pinnedThreads,
        archivedCount: page.archivedCount,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        serverTime: new Date().toISOString(),
      });
    } catch {
      sendError(res, 502, "THREAD_LIST_FAILED", "DexCalc could not load your conversations. Your local list has been kept.");
    }
    return;
  }

  if (mode === "messages") {
    const rawThreadId = req.query.threadId;
    const threadId = Array.isArray(rawThreadId) ? rawThreadId[0] : rawThreadId;
    const rawAfterSeq = req.query.afterSeq;
    const afterSeqText = Array.isArray(rawAfterSeq) ? rawAfterSeq[0] : rawAfterSeq;
    const afterSeq = afterSeqText === undefined ? 0 : Number(afterSeqText);
    const rawLimit = req.query.limit;
    const limitText = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;
    const limit = limitText === undefined ? 100 : Number(limitText);
    if (!validUuid(threadId) || !Number.isSafeInteger(afterSeq) || afterSeq < 0
      || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      sendError(res, 400, "INVALID_THREAD_MESSAGES_REQUEST",
        "Provide threadId, a non-negative afterSeq and limit between 1 and 100.");
      return;
    }
    try {
      const { data: thread, error: threadError } = await context.db.from("agent_threads")
        .select("id,title").eq("id", threadId).eq("user_id", context.user.id)
        .is("deleted_at", null).maybeSingle();
      if (threadError) throw new Error("THREAD_MESSAGES_LOOKUP_FAILED");
      if (!thread) { sendError(res, 404, "THREAD_NOT_FOUND", "The conversation was not found."); return; }
      const page = await getThreadMessagesAfterSeq(context.db, threadId, context.user.id, afterSeq, limit);
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        ok: true, mode: "thread_messages", threadId, afterSeq,
        messages: page.messages, hasMore: page.hasMore, nextAfterSeq: page.nextAfterSeq,
        serverTime: new Date().toISOString(),
      });
    } catch {
      sendError(res, 502, "THREAD_MESSAGES_FAILED", "DexCalc could not load the latest conversation messages.");
    }
    return;
  }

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
        .is("deleted_at", null)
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
        // Build-file generation is durable work, not part of this HTTP poll.
        // The app can continue polling without holding one long request open.
        if (buildJob.phase === "building") {
          const nextRetryAt = typeof buildJob.nextRetryAt === "string"
            ? Date.parse(buildJob.nextRetryAt) : 0;
          const retryReady = !nextRetryAt || !Number.isFinite(nextRetryAt) || nextRetryAt <= Date.now();
          if (retryReady) {
            const leaseToken = randomUUID();
            const claimed = await claimAgentRunProcessing(context.db, runId, leaseToken, 75);
            if (claimed) {
              const backgroundWork = (async (): Promise<void> => {
                try {
                  await processNextAgentBuildStep({
                    db: context.db,
                    runId,
                    threadId: String(run.thread_id),
                    userId: context.user.id,
                  });
                } catch (error) {
                  try {
                    const scheduled = await scheduleAgentBuildRetry({
                      db: context.db,
                      runId,
                      userId: context.user.id,
                      error,
                      maxRetries: 3,
                    });
                    if (!scheduled) await failRunSafely(context.db, runId, context.user.id, error);
                  } catch (retryError) {
                    await failRunSafely(context.db, runId, context.user.id, retryError);
                  }
                } finally {
                  try {
                    await releaseAgentRunProcessing(context.db, runId, leaseToken);
                  } catch {
                    // The lease has a 75-second expiry and can be reclaimed.
                  }
                }
              })();
              waitUntil(backgroundWork);
            }
          }
        }
        envelope = {
          status: "running",
          interactionId: null,
          events: [],
          assistant: null,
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
    const completedEvent = [...events].reverse().find((event) =>
      event.type === "completed" && typeof event.messageId === "string");
    const messageId = completedEvent && typeof completedEvent.messageId === "string"
      ? completedEvent.messageId : null;
    const routeState = await getInteractionState(context.db, runId);
    const activeSkills = getActiveSkillsFromState(routeState);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).json({
      ok: true,
      threadId: run.thread_id,
      conversationId: run.thread_id,
      runId,
      messageId,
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
      buildProgress: (() => {
        const state = isRecord(routeState?.provider_state) && isRecord(routeState.provider_state.buildJob)
          ? routeState.provider_state.buildJob : null;
        const plan = isRecord(state?.plan) ? state.plan : null;
        const files = Array.isArray(plan?.files) ? plan.files : [];
        const completedFiles = Array.isArray(state?.completedPaths) ? state.completedPaths.length : 0;
        const index = typeof state?.nextFileIndex === "number" ? state.nextFileIndex : completedFiles;
        const currentFile = isRecord(files[index]) && typeof files[index].path === "string"
          ? files[index].path : null;
        return state ? {
          phase: typeof state.phase === "string" ? state.phase : "building",
          title: typeof plan?.title === "string" ? plan.title : null,
          completedFiles,
          totalFiles: files.length,
          currentFile,
          attemptCount: typeof state.attemptCount === "number" ? state.attemptCount : 0,
          nextRetryAt: typeof state.nextRetryAt === "string" ? state.nextRetryAt : null,
        } : null;
      })(),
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
