import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAgentImageDimensions } from "./agent-image-metadata.js";

export const AGENT_UPLOAD_BUCKET = "agent-attachments";
export const MAX_LIBRARY_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_LIBRARY_ITEMS_PER_MESSAGE = 8;
export const MAX_LIBRARY_ITEMS_PER_USER = 500;
export const LIBRARY_SIGNED_URL_SECONDS = 15 * 60;
const MAX_THUMBNAIL_BYTES = 512 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp",
  "application/pdf", "text/plain", "text/markdown", "text/csv",
  "application/rtf", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

type UploadKind = "photo" | "file";
type UploadRow = {
  id: string;
  user_id: string;
  kind: UploadKind;
  name: string;
  mime: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  sha256: string | null;
  storage_path: string;
  thumb_path: string | null;
  status: string;
  created_at: string;
  deleted_at: string | null;
};

type LibraryMessage = Record<string, unknown> & { attachments?: unknown };

function dbTables(db: SupabaseClient): any {
  return db as any;
}

export function cleanLibraryFilename(value: string): string {
  const cleaned = value
    .replace(/[\/\\]/g, "_")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^\p{L}\p{N}._() -]/gu, "_")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 180);
  return cleaned || "upload";
}
export function isAllowedLibraryMime(mime: string): boolean {
  return ALLOWED_MIME_TYPES.has(mime.trim().toLowerCase());
}

export function normalizeUploadHash(value: unknown): string | null {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value.trim())) return null;
  return value.trim().toLowerCase();
}

function toPublicUpload(row: UploadRow): Record<string, unknown> {
  return {
    uploadId: String(row.id),
    id: String(row.id),
    kind: row.kind,
    name: row.name,
    mime: row.mime,
    sizeBytes: Number(row.size_bytes),
    width: Number.isInteger(Number(row.width)) && Number(row.width) > 0 ? Number(row.width) : null,
    height: Number.isInteger(Number(row.height)) && Number(row.height) > 0 ? Number(row.height) : null,
    sha256: row.sha256,
    createdAt: row.created_at,
    status: row.status,
  };
}

async function signPath(
  db: SupabaseClient,
  path: string,
  transform?: { width: number; height: number; resize: "cover" | "contain" },
): Promise<string | null> {
  const result = await db.storage.from(AGENT_UPLOAD_BUCKET).createSignedUrl(
    path,
    LIBRARY_SIGNED_URL_SECONDS,
    transform ? { transform } : undefined,
  );
  return result.error || !result.data?.signedUrl ? null : result.data.signedUrl;
}

async async function getThumbnailUrl(db: SupabaseClient, row: UploadRow): Promise<string | null> {
  if (row.thumb_path) {
    const storedThumb = await signPath(db, row.thumb_path);
    if (storedThumb) return storedThumb;
  }
  // Never transform the original into a square cover thumbnail. If no
  // separately uploaded thumbnail exists, Android may display the original
  // URL in an aspect-ratio-preserving container.
  return null;
}

export async function createLibraryUpload(
  db: SupabaseClient,
  args: {
    userId: string;
    name: string;
    mime: string;
    sizeBytes: number;
    sha256?: string | null;
  },
): Promise<Record<string, unknown>> {
  const tables = dbTables(db);
  const mime = args.mime.trim().toLowerCase();
  const name = cleanLibraryFilename(args.name);
  const sha256 = args.sha256 ?? null;
  if (!name || name.length > 180 || !isAllowedLibraryMime(mime)) {
    throw new Error("UPLOAD_TYPE_NOT_ALLOWED");
  }
  if (!Number.isInteger(args.sizeBytes) || args.sizeBytes <= 0 || args.sizeBytes > MAX_LIBRARY_UPLOAD_BYTES) {
    throw new Error("UPLOAD_SIZE_INVALID");
  }

  if (sha256) {
    const { data: duplicate, error } = await tables.from("uploads")
      .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at")
      .eq("user_id", args.userId)
      .eq("sha256", sha256)
      .eq("status", "ready")
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error("UPLOAD_DEDUPE_LOOKUP_FAILED");
    if (duplicate) {
      const row = duplicate as UploadRow;
      return {
        deduplicated: true,
        upload: {
          ...toPublicUpload(row),
          thumbUrl: await getThumbnailUrl(db, row),
        },
      };
    }
  }

  const { count: activeCount, error: quotaError } = await tables.from("uploads")
    .select("id", { count: "exact", head: true })
    .eq("user_id", args.userId)
    .or(`status.eq.ready,and(status.eq.pending_upload,expires_at.gt.${new Date().toISOString()})`);
  if (quotaError) throw new Error("UPLOAD_QUOTA_LOOKUP_FAILED");
  if (Number(activeCount ?? 0) >= MAX_LIBRARY_ITEMS_PER_USER) {
    throw new Error("UPLOAD_QUOTA_EXCEEDED");
  }

  const id = randomUUID();
  const kind: UploadKind = mime.startsWith("image/") ? "photo" : "file";
  const storagePath = `${args.userId}/library/${id}/${name}`;
  const { data: signed, error: signedError } = await db.storage
    .from(AGENT_UPLOAD_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: false });
  if (signedError || !signed?.signedUrl) throw new Error("UPLOAD_URL_CREATE_FAILED");

  const { data: inserted, error: insertError } = await tables.from("uploads").insert({
    id,
    user_id: args.userId,
    kind,
    name,
    mime,
    size_bytes: args.sizeBytes,
    storage_path: storagePath,
    status: "pending_upload",
    expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  }).select("id").maybeSingle();
  if (insertError || !inserted) {
    await db.storage.from(AGENT_UPLOAD_BUCKET).remove([storagePath]).catch(() => undefined);
    throw new Error("UPLOAD_RECORD_CREATE_FAILED");
  }

  // The Android client can render a 480px image thumbnail or the first PDF
  // page and PUT it to this second private signed URL. No preview bytes pass
  // through the Vercel function.
  let thumbnailUploadUrl: string | null = null;
  if (kind === "photo" || mime === "application/pdf") {
    const thumbPath = `${args.userId}/library/${id}/thumb.jpg`;
    const thumb = await db.storage.from(AGENT_UPLOAD_BUCKET)
      .createSignedUploadUrl(thumbPath, { upsert: false });
    if (!thumb.error && thumb.data?.signedUrl) thumbnailUploadUrl = thumb.data.signedUrl;
  }

  return {
    deduplicated: false,
    uploadId: id,
    kind,
    name,
    mime,
    sizeBytes: args.sizeBytes,
    width: null,
    height: null,
    uploadUrl: signed.signedUrl,
    method: "PUT",
    headers: { "Content-Type": mime },
    thumbnailUploadUrl,
    thumbnailMethod: thumbnailUploadUrl ? "PUT" : null,
    thumbnailHeaders: thumbnailUploadUrl ? { "Content-Type": "image/jpeg" } : null,
    expiresInSeconds: 2 * 60 * 60,
    thumbnailMaxBytes: thumbnailUploadUrl ? MAX_THUMBNAIL_BYTES : null,
  };
}

async function findStorageObject(
  db: SupabaseClient,
  path: string,
): Promise<{ size: number; mime: string | null } | null> {
  const parts = path.split("/");
  const fileName = parts.pop() ?? "";
  const folder = parts.join("/");
  const { data, error } = await db.storage.from(AGENT_UPLOAD_BUCKET)
    .list(folder, { limit: 20, search: fileName });
  if (error) throw new Error("UPLOAD_OBJECT_LOOKUP_FAILED");
  const object = (data ?? []).find((item) => item.name === fileName);
  if (!object) return null;
  return {
    size: Number(object.metadata?.size ?? 0),
    mime: typeof object.metadata?.mimetype === "string" ? object.metadata.mimetype.toLowerCase() : null,
  };
}

export async function completeLibraryUpload(
  db: SupabaseClient,
  args: { userId: string; uploadId: string; sha256?: string | null },
): Promise<Record<string, unknown>> {
  const tables = dbTables(db);
  const { data: rowData, error } = await tables.from("uploads")
    .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at,expires_at")
    .eq("id", args.uploadId)
    .eq("user_id", args.userId)
    .maybeSingle();
  if (error) throw new Error("UPLOAD_LOOKUP_FAILED");
  if (!rowData) throw new Error("UPLOAD_NOT_FOUND");
  const row = rowData as UploadRow & { expires_at?: string | null };
  if (row.status === "ready") {
    return { deduplicated: false, upload: { ...toPublicUpload(row), thumbUrl: await getThumbnailUrl(db, row) } };
  }
  if (row.status !== "pending_upload") throw new Error("UPLOAD_NOT_PENDING");
  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) throw new Error("UPLOAD_EXPIRED");

  const object = await findStorageObject(db, row.storage_path);
  if (!object) throw new Error("UPLOAD_OBJECT_MISSING");
  if (object.size !== Number(row.size_bytes) || object.size <= 0 || object.size > MAX_LIBRARY_UPLOAD_BYTES) {
    throw new Error("UPLOAD_SIZE_MISMATCH");
  }
  if (object.mime && object.mime !== row.mime) throw new Error("UPLOAD_MIME_MISMATCH");

  const { data: file, error: downloadError } = await db.storage
    .from(AGENT_UPLOAD_BUCKET).download(row.storage_path);
  if (downloadError || !file) throw new Error("UPLOAD_HASH_VERIFY_FAILED");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength !== Number(row.size_bytes)) throw new Error("UPLOAD_SIZE_MISMATCH");
  const digest = createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
  if (args.sha256 && args.sha256 !== digest) throw new Error("UPLOAD_HASH_MISMATCH");
  const dimensions = row.kind === "photo" ? parseAgentImageDimensions(bytes, row.mime) : null;

  const { data: duplicate, error: duplicateError } = await tables.from("uploads")
    .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at")
    .eq("user_id", args.userId)
    .eq("sha256", digest)
    .eq("status", "ready")
    .is("deleted_at", null)
    .neq("id", row.id)
    .maybeSingle();
  if (duplicateError) throw new Error("UPLOAD_DEDUPE_LOOKUP_FAILED");
  if (duplicate) {
    await db.storage.from(AGENT_UPLOAD_BUCKET).remove([row.storage_path, `${args.userId}/library/${row.id}/thumb.jpg`]);
    await tables.from("uploads").update({
      status: "deleted",
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", row.id).eq("user_id", args.userId);
    const duplicateRow = duplicate as UploadRow;
    return {
      deduplicated: true,
      upload: { ...toPublicUpload(duplicateRow), thumbUrl: await getThumbnailUrl(db, duplicateRow) },
    };
  }

  const thumbPath = `${args.userId}/library/${row.id}/thumb.jpg`;
  const thumbObject = await findStorageObject(db, thumbPath).catch(() => null);
  const verifiedThumbPath = thumbObject
    && thumbObject.size > 0
    && thumbObject.size <= MAX_THUMBNAIL_BYTES
    && (!thumbObject.mime || thumbObject.mime === "image/jpeg")
    ? thumbPath : null;
  if (thumbObject && !verifiedThumbPath) {
    await db.storage.from(AGENT_UPLOAD_BUCKET).remove([thumbPath]).catch(() => undefined);
  }

  const { data: updated, error: updateError } = await tables.from("uploads").update({
    sha256: digest,
    width: dimensions?.width ?? null,
    height: dimensions?.height ?? null,
    thumb_path: verifiedThumbPath,
    status: "ready",
    expires_at: null,
    updated_at: new Date().toISOString(),
  }).eq("id", row.id).eq("user_id", args.userId)
    .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at")
    .single();
  if (updateError || !updated) {
    // A concurrent upload with the same verified digest may have won the
    // unique index. Re-read that row rather than exposing a raw constraint error.
    const { data: concurrent } = await tables.from("uploads")
      .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at")
      .eq("user_id", args.userId).eq("sha256", digest)
      .eq("status", "ready").is("deleted_at", null).maybeSingle();
    if (concurrent) {
      await db.storage.from(AGENT_UPLOAD_BUCKET).remove([row.storage_path]).catch(() => undefined);
      const concurrentRow = concurrent as UploadRow;
      return { deduplicated: true, upload: { ...toPublicUpload(concurrentRow), thumbUrl: await getThumbnailUrl(db, concurrentRow) } };
    }
    throw new Error("UPLOAD_COMPLETE_SAVE_FAILED");
  }

  const ready = updated as UploadRow;
  return {
    deduplicated: false,
    upload: { ...toPublicUpload(ready), thumbUrl: await getThumbnailUrl(db, ready) },
  };
}

function decodeCursor(value: unknown): { createdAt: string; id: string } | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    const row = parsed as Record<string, unknown>;
    if (typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt))
      || typeof row.id !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id)) return null;
    return { createdAt: new Date(row.createdAt).toISOString(), id: row.id };
  } catch {
    return null;
  }
}

function encodeCursor(value: { createdAt: string; id: string }): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export async function listLibraryUploads(
  db: SupabaseClient,
  args: { userId: string; kind?: string; query?: string; cursor?: string; limit?: number },
): Promise<Record<string, unknown>> {
  const tables = dbTables(db);
  const limit = Math.max(1, Math.min(100, Math.floor(args.limit ?? 50)));
  const cursor = args.cursor ? decodeCursor(args.cursor) : null;
  if (args.cursor && !cursor) throw new Error("UPLOAD_CURSOR_INVALID");
  let query = tables.from("uploads").select(
    "id,user_id,kind,name,mime,size_bytes,sha256,storage_path,thumb_path,status,created_at,deleted_at",
  ).eq("user_id", args.userId).eq("status", "ready").is("deleted_at", null);
  if (args.kind && args.kind !== "all") {
    if (args.kind !== "photo" && args.kind !== "file") throw new Error("UPLOAD_KIND_INVALID");
    query = query.eq("kind", args.kind);
  }
  const search = args.query?.trim().replace(/[\\u0000-\\u001f\\u007f]/g, "").slice(0, 100);
  if (search) query = query.ilike("name", `%${search}%`);
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }
  const { data, error } = await query.order("created_at", { ascending: false })
    .order("id", { ascending: false }).limit(limit + 1);
  if (error) throw new Error("UPLOAD_LIBRARY_READ_FAILED");
  const rows = (data ?? []) as UploadRow[];
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const uploads = await Promise.all(page.map(async (row) => ({
    ...toPublicUpload(row),
    thumbUrl: await getThumbnailUrl(db, row),
  })));
  const last = page.at(-1);
  return {
    uploads,
    hasMore,
    nextCursor: hasMore && last ? encodeCursor({
      createdAt: new Date(last.created_at).toISOString(),
      id: last.id,
    }) : null,
  };
}

export async function getLibraryUpload(
  db: SupabaseClient,
  args: { userId: string; uploadId: string },
): Promise<Record<string, unknown> | null> {
  const tables = dbTables(db);
  const { data, error } = await tables.from("uploads")
    .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at")
    .eq("id", args.uploadId).eq("user_id", args.userId)
    .eq("status", "ready").is("deleted_at", null).maybeSingle();
  if (error) throw new Error("UPLOAD_LOOKUP_FAILED");
  if (!data) return null;
  const row = data as UploadRow;
  const url = await signPath(db, row.storage_path);
  if (!url) throw new Error("UPLOAD_SIGNED_URL_FAILED");
  return {
    ...toPublicUpload(row),
    url,
    thumbUrl: await getThumbnailUrl(db, row),
    urlExpiresInSeconds: LIBRARY_SIGNED_URL_SECONDS,
  };
}

export async function softDeleteLibraryUpload(
  db: SupabaseClient,
  args: { userId: string; uploadId: string },
): Promise<boolean> {
  const tables = dbTables(db);
  const now = new Date().toISOString();
  const { data, error } = await tables.from("uploads").update({
    status: "deleted",
    deleted_at: now,
    updated_at: now,
  }).eq("id", args.uploadId).eq("user_id", args.userId)
    .eq("status", "ready").is("deleted_at", null)
    .select("id").maybeSingle();
  if (error) throw new Error("UPLOAD_DELETE_FAILED");
  return Boolean(data);
}

export async function resolveAttachmentReferences(
  db: SupabaseClient,
  args: { userId: string; threadId: string; ids: string[] },
): Promise<{ attachmentIds: string[]; uploadIds: string[] }> {
  const ids = [...new Set(args.ids)];
  if (!ids.length) return { attachmentIds: [], uploadIds: [] };

  const tables = dbTables(db);
  // First preserve IDs that are already conversation-scoped attachments.
  const { data: existingAttachments, error: attachmentError } = await tables.from("agent_attachments")
    .select("id")
    .eq("user_id", args.userId)
    .eq("thread_id", args.threadId)
    .in("id", ids);
  if (attachmentError) throw new Error("ATTACHMENT_REFERENCE_LOOKUP_FAILED");
  const attachmentSet = new Set((existingAttachments ?? []).map((row: { id: string }) => String(row.id)));
  const candidates = ids.filter((id) => !attachmentSet.has(id));
  if (!candidates.length) return { attachmentIds: ids, uploadIds: [] };

  // Older Android builds sometimes put a Library uploadId into the legacy
  // attachmentIds field. Resolve only ready items owned by this account.
  const { data: libraryUploads, error: uploadError } = await tables.from("uploads")
    .select("id")
    .eq("user_id", args.userId)
    .eq("status", "ready")
    .is("deleted_at", null)
    .in("id", candidates);
  if (uploadError) throw new Error("UPLOAD_REFERENCE_LOOKUP_FAILED");
  const uploadSet = new Set((libraryUploads ?? []).map((row: { id: string }) => String(row.id)));
  return {
    attachmentIds: ids.filter((id) => !uploadSet.has(id)),
    uploadIds: candidates.filter((id) => uploadSet.has(id)),
  };
}

export async function linkLibraryUploadsToThread(
  db: SupabaseClient,
  args: { userId: string; threadId: string; uploadIds: string[] },
): Promise<Array<{ id: string; uploadId: string }>> {
  const ids = [...new Set(args.uploadIds)];
  if (ids.length > MAX_LIBRARY_ITEMS_PER_MESSAGE) throw new Error("TOO_MANY_ATTACHMENTS");
  if (!ids.length) return [];
  const tables = dbTables(db);
  const { data: uploads, error } = await tables.from("uploads")
    .select("id,user_id,name,mime,size_bytes,width,height,sha256,storage_path,status,deleted_at")
    .eq("user_id", args.userId).eq("status", "ready").is("deleted_at", null)
    .in("id", ids);
  if (error) throw new Error("UPLOAD_ATTACH_LOOKUP_FAILED");
  if (!uploads || uploads.length !== ids.length) throw new Error("UPLOAD_NOT_FOUND_OR_NOT_OWNED");

  const links: Array<{ id: string; uploadId: string }> = [];
  for (const upload of uploads) {
    const { data: existing, error: existingError } = await tables.from("agent_attachments")
      .select("id").eq("user_id", args.userId).eq("thread_id", args.threadId)
      .eq("upload_id", upload.id).maybeSingle();
    if (existingError) throw new Error("UPLOAD_ATTACH_LOOKUP_FAILED");
    if (existing) {
      links.push({ id: String(existing.id), uploadId: String(upload.id) });
      continue;
    }
    const { data: inserted, error: insertError } = await tables.from("agent_attachments").insert({
      user_id: args.userId,
      thread_id: args.threadId,
      upload_id: upload.id,
      storage_path: upload.storage_path,
      original_filename: upload.name,
      content_type: upload.mime,
      byte_size: upload.size_bytes,
      width: upload.width ?? null,
      height: upload.height ?? null,
      sha256: upload.sha256,
      status: "ready",
      extraction_status: "pending",
    }).select("id").maybeSingle();
    if (insertError || !inserted) {
      const { data: raced } = await tables.from("agent_attachments")
        .select("id").eq("user_id", args.userId).eq("thread_id", args.threadId)
        .eq("upload_id", upload.id).maybeSingle();
      if (!raced) throw new Error("UPLOAD_ATTACH_CREATE_FAILED");
      links.push({ id: String(raced.id), uploadId: String(upload.id) });
    } else {
      links.push({ id: String(inserted.id), uploadId: String(upload.id) });
    }
  }
  return links;
}

export async function hydrateMessageAttachmentPreviews(
  db: SupabaseClient,
  userId: string,
  messages: LibraryMessage[],
): Promise<LibraryMessage[]> {
  const table = dbTables(db);
  const attachments = messages.flatMap((message) => Array.isArray(message.attachments)
    ? message.attachments.filter((item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null && !Array.isArray(item))
    : []);
  if (!attachments.length) return messages;
  const uploadIds = [...new Set(attachments.map((item) => item.uploadId)
    .filter((value): value is string => typeof value === "string"))];
  const attachmentIds = [...new Set(attachments.map((item) => item.id)
    .filter((value): value is string => typeof value === "string"))];

  const uploadMap = new Map<string, UploadRow>();
  if (uploadIds.length) {
    const { data, error } = await table.from("uploads")
      .select("id,user_id,kind,name,mime,size_bytes,width,height,sha256,storage_path,thumb_path,status,created_at,deleted_at")
      .eq("user_id", userId).in("id", uploadIds);
    if (error) throw new Error("MESSAGE_UPLOAD_PREVIEW_LOOKUP_FAILED");
    for (const row of (data ?? []) as UploadRow[]) uploadMap.set(String(row.id), row);
  }

  const legacyMap = new Map<string, Record<string, unknown>>();
  if (attachmentIds.length) {
    const { data, error } = await table.from("agent_attachments")
      .select("id,user_id,storage_path,original_filename,content_type,byte_size,width,height")
      .eq("user_id", userId).in("id", attachmentIds);
    if (error) throw new Error("MESSAGE_ATTACHMENT_PREVIEW_LOOKUP_FAILED");
    for (const row of data ?? []) legacyMap.set(String(row.id), row);
  }

  const previewCache = new Map<string, { url: string | null; thumbUrl: string | null }>();
  const enriched = await Promise.all(messages.map(async (message) => {
    const raw = Array.isArray(message.attachments) ? message.attachments : [];
    const mapped = await Promise.all(raw.map(async (item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const ref = item as Record<string, unknown>;
      const uploadId = typeof ref.uploadId === "string" ? ref.uploadId : null;
      const attachmentId = typeof ref.id === "string" ? ref.id : null;
      const row = uploadId ? uploadMap.get(uploadId) : undefined;
      const legacy = attachmentId ? legacyMap.get(attachmentId) : undefined;
      const name = row?.name ?? (typeof ref.fileName === "string" ? ref.fileName
        : typeof legacy?.original_filename === "string" ? legacy.original_filename : "Attachment");
      const mime = row?.mime ?? (typeof ref.contentType === "string" ? ref.contentType
        : typeof legacy?.content_type === "string" ? legacy.content_type : "application/octet-stream");
      const sizeBytes = row ? Number(row.size_bytes) : Number(ref.byteSize ?? legacy?.byte_size ?? 0);
      const storagePath = row?.storage_path ?? (typeof legacy?.storage_path === "string" ? legacy.storage_path : null);
      let url: string | null = null;
      let thumbUrl: string | null = null;
      if (storagePath) {
        const cacheKey = uploadId ?? attachmentId ?? storagePath;
        const cached = previewCache.get(cacheKey);
        if (cached) {
          url = cached.url;
          thumbUrl = cached.thumbUrl;
        } else {
          url = await signPath(db, storagePath);
          if (row) thumbUrl = await getThumbnailUrl(db, row);
          else if (mime.startsWith("image/")) {
            // Legacy attachments have no separate thumbnail; use the original
            // only and let Android fit it without cropping.
            thumbUrl = null;
          }
          previewCache.set(cacheKey, { url, thumbUrl });
        }
      }
      return {
        uploadId,
        attachmentId,
        name,
        mime,
        sizeBytes,
        width: row ? row.width ?? null : legacy?.width ?? null,
        height: row ? row.height ?? null : legacy?.height ?? null,
        kind: row?.kind ?? (mime.startsWith("image/") ? "photo" : "file"),
        thumbUrl,
        previewUrl: url,
      };
    }));
    return { ...message, attachments: mapped.filter(Boolean) };
  }));
  return enriched;
}

export function hashUploadBytes(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}
