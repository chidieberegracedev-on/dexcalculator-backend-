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
  isRecord,
  requireOpenAIConfig,
  claimAgentRunProcessing,
  releaseAgentRunProcessing,
  sendError,
  submitToolResults,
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
  const runId = body.runId;
  if (!validUuid(runId)
    || (body.interactionId !== undefined && body.interactionId !== null
      && (typeof body.interactionId !== "string" || body.interactionId.length < 1))
    || !Array.isArray(body.toolResults) || body.toolResults.length < 1 || body.toolResults.length > 10) {
    sendError(res, 400, "INVALID_TOOL_RESULTS", "Provide a valid runId and between 1 and 10 tool results.");
    return;
  }

  try {
    const run = await getOwnedRun(context.db, runId, context.user.id);
    if (!run) {
      sendError(res, 404, "RUN_NOT_FOUND", "The requested agent run was not found.");
      return;
    }
    if (run.status !== "awaiting_tool") {
      sendError(res, 409, "RUN_NOT_WAITING_FOR_TOOLS", "This run is not currently waiting for Android tool results.");
      return;
    }
    const toolResults = body.toolResults.filter(isRecord);
    if (toolResults.length !== body.toolResults.length) {
      sendError(res, 400, "INVALID_TOOL_RESULTS", "Each tool result must be a JSON object.");
      return;
    }
    const leaseToken = randomUUID();
    const claimed = await claimAgentRunProcessing(context.db, runId, leaseToken, 45);
    if (!claimed) {
      sendError(res, 409, "RUN_BUSY", "This agent run is already processing another operation. Retry shortly.");
      return;
    }
    try {
      const result = await submitToolResults({
        db: context.db,
        moneyDb: context.moneyDb,
        run,
        runId,
        userId: context.user.id,
        toolResults,
        interactionId: typeof body.interactionId === "string" ? body.interactionId : undefined,
        clientContext: body.clientContext,
      });
      res.setHeader("Cache-Control", "private, no-store");
      const envelope = successEnvelope(String(run.thread_id), runId, result);
      envelope.activeSkills = getActiveSkillsFromState(await getInteractionState(context.db, runId));
      envelope.events = await getRunEvents(context.db, runId, context.user.id);
      envelope.messages = await getThreadMessages(context.db, String(run.thread_id), context.user.id, runId);
      res.status(200).json(envelope);
    } finally {
      await releaseAgentRunProcessing(context.db, runId, leaseToken);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("TOOL_RESULT") || message.includes("PENDING_TOOL")) {
      sendError(res, 409, "TOOL_RESULT_REJECTED", "The tool result does not match a pending action for this run.");
      return;
    }
    sendError(res, 502, "AGENT_CONTINUE_FAILED", "DexCalc Agent could not continue this request.");
  }
}
