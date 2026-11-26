import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  createLibraryUpload,
  listLibraryUploads,
  normalizeUploadHash,
} from "../../../src/server/agent-uploads.js";
import { getBody, handleAgentAuth, sendError } from "../../../src/server/agent-runtime.js";

function queryValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const context = await handleAgentAuth(req, res);
  if (!context) return;

  if (req.method === "GET") {
    try {
      const limitRaw = queryValue(req.query.limit);
      const limit = limitRaw === undefined ? 50 : Number(limitRaw);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        sendError(res, 400, "UPLOAD_LIMIT_INVALID", "limit must be between 1 and 100.");
        return;
      }
      const result = await listLibraryUploads(context.db, {
        userId: context.user.id,
        kind: queryValue(req.query.kind),
        query: queryValue(req.query.q),
        cursor: queryValue(req.query.cursor),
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
  sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or POST.");
}
