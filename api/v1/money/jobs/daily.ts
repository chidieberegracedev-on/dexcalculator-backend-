import { createHash, timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createSupabaseAdminClient } from "../../../../src/server/supabase-admin.js";
import { processDailyMoneyJob } from "../../../../src/server/money-manager-daily.js";

function suppliedSecret(req: VercelRequest): string {
  const header = req.headers["x-dexcalc-money-job-secret"];
  return typeof header === "string" ? header.trim()
    : Array.isArray(header) ? String(header[0] ?? "").trim() : "";
}
function isAuthorized(req: VercelRequest, expected: string): boolean {
  const supplied = suppliedSecret(req);
  if (!supplied || !expected) return false;
  const expectedHash = Uint8Array.from(createHash("sha256").update(expected).digest());
  const suppliedHash = Uint8Array.from(createHash("sha256").update(supplied).digest());
  return timingSafeEqual(expectedHash, suppliedHash);
}
function bodyObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? parsed as Record<string, unknown> : {};
    } catch { return {}; }
  }
  return {};
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use POST." } });
    return;
  }
  const expected = process.env.MONEY_DAILY_JOB_SECRET?.trim() ?? "";
  if (expected.length < 32) {
    res.status(503).json({ ok: false, error: { code: "MONEY_DAILY_JOB_NOT_CONFIGURED", message: "The daily Money Manager job is not configured." } });
    return;
  }
  if (!isAuthorized(req, expected)) {
    res.status(401).json({ ok: false, error: { code: "UNAUTHORIZED", message: "A valid job secret is required." } });
    return;
  }

  const body = bodyObject(req.body);
  const cursor = body.cursor === undefined || body.cursor === null || body.cursor === ""
    ? null : typeof body.cursor === "string" && UUID.test(body.cursor) ? body.cursor : "invalid";
  if (cursor === "invalid") {
    res.status(400).json({ ok: false, error: { code: "INVALID_CURSOR", message: "cursor must be a valid user UUID." } });
    return;
  }
  const batchSize = Number.isInteger(body.batchSize) ? Number(body.batchSize) : 100;
  const timeBudgetMs = Number.isInteger(body.timeBudgetMs) ? Number(body.timeBudgetMs) : 45_000;
  try {
    const db = createSupabaseAdminClient();
    const result = await processDailyMoneyJob({ db, cursor, batchSize, timeBudgetMs });
    res.status(200).json(result);
  } catch {
    res.status(500).json({
      ok: false,
      error: { code: "MONEY_DAILY_JOB_FAILED", message: "The daily Money Manager batch could not be completed." },
    });
  }
}
