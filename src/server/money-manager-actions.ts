/**
 * User-authorized resolution of a pending Money Manager proposal.
 * The Android app calls this only after its normal Room/repository operation
 * has completed. The service client updates this one user's action row because
 * the live schema intentionally grants the authenticated role read-only access.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, any>;
const asString = (value: unknown): string => typeof value === "string" ? value : "";

export type MoneyActionResolution = "applied" | "rejected" | "failed";
export type MoneyActionResolutionResult =
  | { ok: true; action: Row }
  | { ok: false; status: number; code: string; message: string };

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function resolveMoneyManagerAction(args: {
  userDb: SupabaseClient;
  adminDb: SupabaseClient;
  userId: string;
  actionId: string;
  resolution: MoneyActionResolution;
  result?: Row | null;
  now?: Date;
}): Promise<MoneyActionResolutionResult> {
  const now = args.now ?? new Date();
  const nowIso = now.toISOString();

  const { data: ownedRow, error: readError } = await (args.userDb as any)
    .from("money_agent_actions")
    .select("id,user_id,status,expires_at")
    .eq("id", args.actionId)
    .eq("user_id", args.userId)
    .maybeSingle();

  if (readError) {
    return { ok: false, status: 503, code: "MONEY_ACTION_READ_FAILED", message: "The pending action could not be checked securely." };
  }
  if (!isRecord(ownedRow)) {
    return { ok: false, status: 404, code: "MONEY_ACTION_NOT_FOUND", message: "The pending action was not found." };
  }
  if (asString(ownedRow.status) !== "pending") {
    return { ok: false, status: 409, code: "MONEY_ACTION_NOT_PENDING", message: "This action is no longer pending." };
  }

  const expiresAt = asString(ownedRow.expires_at);
  if (expiresAt && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) <= now.getTime()) {
    await (args.adminDb as any).from("money_agent_actions")
      .update({
        status: "expired",
        decided_at: nowIso,
        applied_at: null,
        result: { code: "EXPIRED", message: "This proposal expired before it was resolved." },
      })
      .eq("id", args.actionId).eq("user_id", args.userId).eq("status", "pending");
    return { ok: false, status: 409, code: "MONEY_ACTION_EXPIRED", message: "This proposal expired after seven days and can no longer be applied." };
  }

  const update: Row = {
    status: args.resolution,
    decided_at: nowIso,
    applied_at: args.resolution === "applied" ? nowIso : null,
    result: args.result ?? null,
  };
  const { data, error } = await (args.adminDb as any).from("money_agent_actions")
    .update(update)
    .eq("id", args.actionId)
    .eq("user_id", args.userId)
    .eq("status", "pending")
    .select("id,type,title,status,decided_at,applied_at,result")
    .maybeSingle();

  if (error) {
    return { ok: false, status: 503, code: "MONEY_ACTION_UPDATE_FAILED", message: "The action result could not be saved." };
  }
  if (!isRecord(data)) {
    return { ok: false, status: 409, code: "MONEY_ACTION_NOT_PENDING", message: "This action was already resolved or is no longer pending." };
  }
  return { ok: true, action: data };
}
