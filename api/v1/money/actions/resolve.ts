import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  getBody, handleAgentAuth, isRecord, sendError, validUuid,
} from "../../../../src/server/agent-runtime.js";
import { resolveMoneyManagerAction, type MoneyActionResolution } from "../../../../src/server/money-manager-actions.js";

const RESOLUTIONS = new Set<MoneyActionResolution>(["applied", "rejected", "failed"]);
const MAX_RESULT_BYTES = 4_000;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST.");
    return;
  }
  const context = await handleAgentAuth(req, res);
  if (!context) return;

  const body = getBody(req);
  if (!validUuid(body.actionId) || typeof body.resolution !== "string"
    || !RESOLUTIONS.has(body.resolution as MoneyActionResolution)) {
    sendError(res, 400, "INVALID_MONEY_ACTION_RESOLUTION", "Provide an actionId and a resolution of applied, rejected or failed.");
    return;
  }
  const result = body.result === undefined || body.result === null ? null : isRecord(body.result) ? body.result : null;
  if (body.result !== undefined && body.result !== null && !isRecord(body.result)) {
    sendError(res, 400, "INVALID_MONEY_ACTION_RESULT", "result must be a JSON object or null.");
    return;
  }
  if (result && Buffer.byteLength(JSON.stringify(result), "utf8") > MAX_RESULT_BYTES) {
    sendError(res, 413, "MONEY_ACTION_RESULT_TOO_LARGE", "The action result must be no larger than 4 KB.");
    return;
  }
  if (body.resolution === "applied" && !result) {
    sendError(res, 400, "MONEY_ACTION_RESULT_REQUIRED", "An applied action must include the app's successful repository result.");
    return;
  }

  try {
    const outcome = await resolveMoneyManagerAction({
      userDb: context.moneyDb,
      adminDb: context.db,
      userId: context.user.id,
      actionId: body.actionId,
      resolution: body.resolution as MoneyActionResolution,
      result,
    });
    if (!outcome.ok) {
      sendError(res, outcome.status, outcome.code, outcome.message);
      return;
    }
    res.status(200).json({ ok: true, asOf: new Date().toISOString(), action: outcome.action });
  } catch {
    sendError(res, 503, "MONEY_ACTION_RESOLUTION_FAILED", "The Money Manager action result could not be saved.");
  }
}
