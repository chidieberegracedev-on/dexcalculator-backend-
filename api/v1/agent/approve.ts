import { randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  getBody,
  getOwnedRun,
  getInteractionState,
  getActiveSkillsFromState,
  getRunEvents,
  getThreadMessages,
  handleAgentAuth,
  requireOpenAIConfig,
  claimAgentRunProcessing,
  releaseAgentRunProcessing,
  sendError,
  submitApproval,
  successEnvelope,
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
  if (!requireOpenAIConfig(res)) return;

  const body = getBody(req);
  if (!validUuid(body.runId) || !validUuid(body.approvalId) || typeof body.approved !== "boolean") {
    sendError(res, 400, "INVALID_APPROVAL", "Provide runId, approvalId and an approved boolean.");
    return;
  }

  try {
    const run = await getOwnedRun(context.db, body.runId, context.user.id);
    if (!run) {
      sendError(res, 404, "RUN_NOT_FOUND", "The requested agent run was not found.");
      return;
    }
    if (run.status !== "awaiting_approval") {
      sendError(res, 409, "APPROVAL_NOT_PENDING", "This run is not waiting for approval.");
      return;
    }

    const leaseToken = randomUUID();
    const claimed = await claimAgentRunProcessing(context.db, body.runId, leaseToken, 45);
    if (!claimed) {
      sendError(res, 409, "RUN_BUSY", "This agent run is already processing another operation. Retry shortly.");
      return;
    }
    try {
      const result = await submitApproval({
        db: context.db,
        moneyDb: context.moneyDb,
        run,
        runId: body.runId,
        userId: context.user.id,
        approvalId: body.approvalId,
        approved: body.approved,
        toolResult: body.toolResult,
        userNote: typeof body.userNote === "string" ? body.userNote : undefined,
        clientContext: body.clientContext,
      });
      res.setHeader("Cache-Control", "private, no-store");
      const envelope = successEnvelope(String(run.thread_id), body.runId, result);
      envelope.activeSkills = getActiveSkillsFromState(await getInteractionState(context.db, body.runId));
      envelope.events = await getRunEvents(context.db, body.runId, context.user.id);
      envelope.messages = await getThreadMessages(context.db, String(run.thread_id), context.user.id, body.runId);
      res.status(200).json(envelope);
    } finally {
      await releaseAgentRunProcessing(context.db, body.runId, leaseToken);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("APPROVAL") || message.includes("PENDING_APPROVAL")) {
      sendError(res, 409, "APPROVAL_REJECTED", "The approval request is invalid or no longer pending.");
      return;
    }
    sendError(res, 502, "AGENT_APPROVAL_FAILED", "DexCalc Agent could not process the approval.");
  }
}
