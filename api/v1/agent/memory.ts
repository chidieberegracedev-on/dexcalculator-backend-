import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  deleteAllUserMemories,
  deleteUserMemory,
  exportUserMemory,
  getUserMemoryHistory,
  getUserMemorySettings,
  getUserMemorySummary,
  listUserMemories,
  saveUserManagedMemory,
  setThreadIncognito,
  setUserMemoryEnabled,
  updateUserMemory,
} from "../../../src/server/agent-memory.js";
import { getBody, handleAgentAuth, sendError, validUuid } from "../../../src/server/agent-runtime.js";
import { isAgentV2EnabledForUser } from "../../../src/server/config.js";
import {
  completeUserAvatarUpload,
  createUserAvatarUpload,
  deleteUserAccount,
  deleteUserAvatar,
  getUserAccountProfile,
  updateUserAccountProfile,
} from "../../../src/server/account-profile.js";

function queryValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");
}

function errorResponse(res: VercelResponse, error: unknown): void {
  const code = error instanceof Error ? error.message : "AGENT_MEMORY_FAILED";
  const status = code === "THREAD_NOT_FOUND" || code === "MEMORY_NOT_FOUND" ? 404
    : code === "AGENT_MEMORY_FEATURE_DISABLED" ? 503
    : code === "MEMORY_DISABLED" ? 409
    : code === "MEMORY_CONSENT_REQUIRED" ? 428
    : code === "ACCOUNT_AVATAR_NOT_UPLOADED" ? 409
    : code.includes("NOT_OWNED") ? 403
    : code.includes("INVALID") || code.includes("NOT_ALLOWED") || code.includes("REQUIRED")
      || code.includes("REJECTED") || code.includes("CONFIRMATION") || code === "MEMORY_UPDATE_EMPTY" ? 400
    : 500;
  sendError(res, status, code, status >= 500
    ? "DexCalc could not complete this account or memory operation. Please retry."
    : "The memory request was not accepted. Check the supplied values and try again.");
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const context = await handleAgentAuth(req, res);
  if (!context) return;
  res.setHeader("Cache-Control", "private, no-store");

  try {
    if (req.method === "GET") {
      const mode = queryValue(req.query.mode) || "settings";
      const threadId = queryValue(req.query.threadId);
      if (threadId && !validUuid(threadId)) {
        sendError(res, 400, "INVALID_THREAD_ID", "threadId must be a UUID.");
        return;
      }

      if (mode === "profile") {
        const profile = await getUserAccountProfile(context.db, context.user);
        res.status(200).json({ ok: true, profile });
        return;
      }
      if (mode === "settings") {
        const settings = await getUserMemorySettings(context.db, {
          userId: context.user.id,
          threadId: threadId || undefined,
        });
        res.status(200).json({
          ok: true,
          settings,
          featureAvailable: isAgentV2EnabledForUser(context.user.id),
          consentCopy: "When enabled, DexCalc may save useful facts you state so they can help in future conversations. You can review, edit, export or delete saved memories, or pause memory at any time. Incognito conversations do not read or create memories. Sensitive information such as passwords, account numbers, identity numbers and health details is not saved.",
        });
        return;
      }
      if (mode === "list") {
        const memories = await listUserMemories(context.db, {
          userId: context.user.id,
          query: queryValue(req.query.q) || undefined,
          includeDeleted: queryValue(req.query.includeDeleted) === "true",
        });
        res.status(200).json({ ok: true, memories });
        return;
      }
      if (mode === "summary") {
        const summary = await getUserMemorySummary(context.db, context.user.id);
        res.status(200).json({ ok: true, ...summary });
        return;
      }
      if (mode === "history") {
        const memoryId = queryValue(req.query.memoryId);
        if (memoryId && !validUuid(memoryId)) {
          sendError(res, 400, "INVALID_MEMORY_ID", "memoryId must be a UUID.");
          return;
        }
        const history = await getUserMemoryHistory(context.db, {
          userId: context.user.id,
          memoryId: memoryId || undefined,
        });
        res.status(200).json({ ok: true, history });
        return;
      }
      if (mode === "export") {
        const memoryData = await exportUserMemory(context.db, context.user.id);
        res.status(200).json({ ok: true, memoryData });
        return;
      }
      sendError(res, 400, "INVALID_MEMORY_MODE", "Supported modes are profile, settings, list, summary, history and export.");
      return;
    }

    if (req.method === "POST") {
      const body = getBody(req);
      const action = typeof body.action === "string" ? body.action : "";
      if (action === "update_profile") {
        const patch: Record<string, unknown> = {};
        if (Object.prototype.hasOwnProperty.call(body, "displayName")) patch.displayName = body.displayName;
        if (Object.prototype.hasOwnProperty.call(body, "preferredName")) patch.preferredName = body.preferredName;
        const profile = await updateUserAccountProfile(context.db, context.user, patch);
        res.status(200).json({ ok: true, profile });
        return;
      }
      if (action === "create_avatar_upload") {
        const upload = await createUserAvatarUpload(context.db, context.user.id, {
          contentType: body.contentType,
          byteSize: body.byteSize,
        });
        res.status(200).json({ ok: true, upload });
        return;
      }
      if (action === "complete_avatar_upload") {
        const profile = await completeUserAvatarUpload(context.db, context.user, body.path);
        res.status(200).json({ ok: true, profile });
        return;
      }
      if (action === "delete_avatar") {
        const profile = await deleteUserAvatar(context.db, context.user);
        res.status(200).json({ ok: true, profile });
        return;
      }
      if (action === "delete_account") {
        if (body.confirm !== true) {
          sendError(res, 400, "ACCOUNT_DELETE_CONFIRMATION_REQUIRED", "Set confirm to true to delete the account.");
          return;
        }
        await deleteUserAccount(context.db, context.user, body.confirmationEmail);
        res.status(200).json({ ok: true, deleted: true });
        return;
      }
      if (action === "set_enabled") {
        if (body.enabled === true && !isAgentV2EnabledForUser(context.user.id)) {
          sendError(res, 503, "AGENT_MEMORY_FEATURE_DISABLED", "Memory is not enabled on this backend yet.");
          return;
        }
        if (typeof body.enabled !== "boolean") {
          sendError(res, 400, "INVALID_MEMORY_ENABLED", "enabled must be a boolean.");
          return;
        }
        const settings = await setUserMemoryEnabled(context.db, {
          userId: context.user.id,
          enabled: body.enabled,
          consentAccepted: body.consentAccepted === true,
        });
        res.status(200).json({ ok: true, settings });
        return;
      }
      if (action === "set_incognito") {
        if (!validUuid(body.threadId) || typeof body.incognito !== "boolean") {
          sendError(res, 400, "INVALID_INCOGNITO_REQUEST", "Provide a valid threadId and boolean incognito value.");
          return;
        }
        await setThreadIncognito(context.db, {
          userId: context.user.id,
          threadId: body.threadId,
          incognito: body.incognito,
        });
        res.status(200).json({ ok: true, threadId: body.threadId, incognito: body.incognito });
        return;
      }
      if (action === "save") {
        if (!isAgentV2EnabledForUser(context.user.id)) {
          sendError(res, 503, "AGENT_MEMORY_FEATURE_DISABLED", "Memory is not enabled on this backend yet.");
          return;
        }
        const currentSettings = await getUserMemorySettings(context.db, { userId: context.user.id });
        if (currentSettings.enabled !== true) {
          sendError(res, 409, "MEMORY_DISABLED", "Enable memory before adding a saved memory.");
          return;
        }
        const memory = await saveUserManagedMemory(context.db, {
          userId: context.user.id,
          kind: typeof body.kind === "string" ? body.kind : "",
          key: typeof body.key === "string" ? body.key : "",
          value: typeof body.value === "string" ? body.value : "",
          explicitFinancial: body.explicitFinancial === true,
          evidenceMessageId: validUuid(body.evidenceMessageId) ? body.evidenceMessageId : null,
        });
        res.status(200).json({ ok: true, memory });
        return;
      }
      if (action === "update") {
        if (!validUuid(body.memoryId) || typeof body.patch !== "object" || body.patch === null || Array.isArray(body.patch)) {
          sendError(res, 400, "INVALID_MEMORY_UPDATE", "Provide memoryId and a patch object.");
          return;
        }
        const memory = await updateUserMemory(context.db, {
          userId: context.user.id,
          memoryId: body.memoryId,
          patch: body.patch as Record<string, unknown>,
          explicitFinancial: body.explicitFinancial === true,
        });
        res.status(200).json({ ok: true, memory });
        return;
      }
      if (action === "delete") {
        if (!validUuid(body.memoryId)) {
          sendError(res, 400, "INVALID_MEMORY_ID", "Provide a valid memoryId.");
          return;
        }
        await deleteUserMemory(context.db, { userId: context.user.id, memoryId: body.memoryId });
        res.status(200).json({ ok: true, deleted: true, memoryId: body.memoryId });
        return;
      }
      if (action === "delete_all") {
        if (body.confirm !== true) {
          sendError(res, 400, "MEMORY_DELETE_ALL_CONFIRMATION_REQUIRED", "Set confirm to true to delete all saved memories.");
          return;
        }
        await deleteAllUserMemories(context.db, context.user.id);
        res.status(200).json({ ok: true, deletedAll: true });
        return;
      }
      sendError(res, 400, "INVALID_MEMORY_ACTION", "Supported actions are update_profile, create_avatar_upload, complete_avatar_upload, delete_avatar, delete_account, set_enabled, set_incognito, save, update, delete and delete_all.");
      return;
    }

    res.setHeader("Allow", "GET, POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or POST.");
  } catch (error) {
    errorResponse(res, error);
  }
}
