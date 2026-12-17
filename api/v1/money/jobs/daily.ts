import { createHash, timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { waitUntil } from "@vercel/functions";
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
  // Leave time for the next continuation invocation inside the 60-second Vercel function cap.
  const requestedBudget = Number.isInteger(body.timeBudgetMs) ? Number(body.timeBudgetMs) : 25_000;
  const timeBudgetMs = Math.max(1_000, Math.min(25_000, requestedBudget));
  const continuationDepth = Number.isInteger(body.continuationDepth) ? Number(body.continuationDepth) : 0;
  if (continuationDepth < 0 || continuationDepth > 50) {
    res.status(400).json({ ok: false, error: { code: "INVALID_CONTINUATION_DEPTH", message: "continuationDepth must be between 0 and 50." } });
    return;
  }
  try {
    const db = createSupabaseAdminClient();
    const result = await processDailyMoneyJob({ db, cursor, batchSize, timeBudgetMs });
    let continuationScheduled = false;
    if (result.hasMore && result.nextCursor && continuationDepth < 50) {
      const configuredOrigin = process.env.DEXCALC_BACKEND_URL?.trim();
      const vercelOrigin = process.env.VERCEL_URL?.trim()
        ? "https://" + process.env.VERCEL_URL.trim() : "";
      const origin = (configuredOrigin || vercelOrigin).replace(/\/+$/, "");
      if (origin) {
        continuationScheduled = true;
        const continuationBody = {
          cursor: result.nextCursor, batchSize, timeBudgetMs,
          continuationDepth: continuationDepth + 1,
        };
        const continuation = fetch(origin + "/api/v1/money/jobs/daily", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-dexcalc-money-job-secret": expected,
          },
          body: JSON.stringify(continuationBody),
          signal: AbortSignal.timeout(55_000),
        }).then((response) => {
          if (!response.ok) console.warn("money_daily_continuation_failed", response.status);
        }).catch(() => {
          console.warn("money_daily_continuation_failed");
        });
        waitUntil(continuation);
      }
    }
    res.status(200).json({
      ...result,
      continuationScheduled,
      ...(continuationDepth >= 50 && result.hasMore ? { continuationLimitReached: true } : {}),
    });
  } catch {
    res.status(500).json({
      ok: false,
      error: { code: "MONEY_DAILY_JOB_FAILED", message: "The daily Money Manager batch could not be completed." },
    });
  }
}
