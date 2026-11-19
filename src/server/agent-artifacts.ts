import type { SupabaseClient } from "@supabase/supabase-js";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "./supabase-admin.js";
import { serverConfig } from "./config.js";

export const AGENT_ARTIFACT_BUCKET = "agent-artifacts";
export const ARTIFACT_PREVIEW_TTL_SECONDS = 10 * 60;
export const ARTIFACT_DOWNLOAD_TTL_SECONDS = 60 * 60;
const MAX_WEBSITE_FILES = 12;
const MAX_WEBSITE_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 1024 * 1024;

type AdminDb = ReturnType<typeof createSupabaseAdminClient>;
type GeneratedFile = { path: string; contentType: string; content: string };
type SignedLinks = {
  artifactId: string;
  previewUrl: string | null;
  downloadUrl: string;
  downloadExpiresInSeconds: number;
  fileCount: number;
  byteSize: number;
};

const ALLOWED_PROJECT_TYPES = new Set([
  "text/html", "text/css", "application/javascript", "text/javascript",
  "application/json", "text/plain", "text/markdown", "text/csv", "image/svg+xml",
]);
const ALLOWED_DOWNLOAD_TYPES = new Set([
  ...ALLOWED_PROJECT_TYPES, "application/xml",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanDisplayName(value: string, fallback: string): string {
  const cleaned = value.replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .replace(/[^\p{L}\p{N}._() -]/gu, "_").trim().replace(/^\.+/, "").slice(0, 120);
  return cleaned || fallback;
}

function safeProjectPath(value: string): string {
  const normalized = value.trim().replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || /^[a-z]+:/i.test(normalized)
    || normalized.split("/").some((part) => !part || part === "." || part === "..")
    || normalized.includes("\u0000") || normalized.length > 180) {
    throw new Error("ARTIFACT_PATH_INVALID");
  }
  return normalized;
}

function getPublicApiBaseUrl(): string {
  const configured = process.env.DEXCALC_PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const deploymentHost = process.env.VERCEL_PROJECT_PRODUCTION_URL
    || process.env.VERCEL_URL
    || "dexcalculator-backend.vercel.app";
  return `https://${deploymentHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
}

function getSigningSecret(): string {
  const secret = serverConfig.supabaseSecretKey;
  if (!secret || secret.length < 24) throw new Error("ARTIFACT_SIGNING_SECRET_UNAVAILABLE");
  return secret;
}

function issuePreviewToken(artifactId: string, userId: string): string {
  const payload = Buffer.from(JSON.stringify({
    artifactId, userId, exp: Math.floor(Date.now() / 1000) + ARTIFACT_PREVIEW_TTL_SECONDS,
  })).toString("base64url");
  const signature = createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function verifyPreviewToken(token: string, artifactId: string): { userId: string } {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) throw new Error("ARTIFACT_PREVIEW_TOKEN_INVALID");
  const expected = createHmac("sha256", getSigningSecret()).update(payload).digest();
  let received: Buffer;
  try { received = Buffer.from(signature, "base64url"); } catch { throw new Error("ARTIFACT_PREVIEW_TOKEN_INVALID"); }
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new Error("ARTIFACT_PREVIEW_TOKEN_INVALID");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); }
  catch { throw new Error("ARTIFACT_PREVIEW_TOKEN_INVALID"); }
  if (!isRecord(parsed) || parsed.artifactId !== artifactId
    || typeof parsed.userId !== "string" || typeof parsed.exp !== "number") {
    throw new Error("ARTIFACT_PREVIEW_TOKEN_INVALID");
  }
  if (parsed.exp < Math.floor(Date.now() / 1000)) throw new Error("ARTIFACT_PREVIEW_EXPIRED");
  return { userId: parsed.userId };
}

function buildPreviewUrl(artifactId: string, userId: string): string {
  const token = issuePreviewToken(artifactId, userId);
  return `${getPublicApiBaseUrl()}/api/v1/agent/artifacts/preview?artifactId=${encodeURIComponent(artifactId)}&token=${encodeURIComponent(token)}`;
}

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i]!;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP writer using STORE entries (no external dependency, deterministic and widely compatible). */
export function createStoredZip(files: Array<{ path: string; bytes: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const dosDate = 0x21; // 1980-01-01
  for (const file of files) {
    const name = Buffer.from(file.path, "utf8");
    const checksum = crc32(file.bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(0, 8); // STORE
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(file.bytes.length, 18);
    local.writeUInt32LE(file.bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, file.bytes);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(file.bytes.length, 20);
    central.writeUInt32LE(file.bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + file.bytes.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

async function assertOwnedThread(db: AdminDb, threadId: string, userId: string): Promise<void> {
  const { data, error } = await db.from("agent_threads")
    .select("id").eq("id", threadId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("ARTIFACT_THREAD_LOOKUP_FAILED");
  if (!data) throw new Error("ARTIFACT_THREAD_NOT_FOUND");
}

async function createSignedLinks(db: AdminDb, row: Record<string, unknown>): Promise<SignedLinks> {
  const artifactId = String(row.id);
  const downloadPath = String(row.download_storage_path);
  const { data, error } = await db.storage.from(AGENT_ARTIFACT_BUCKET)
    .createSignedUrl(downloadPath, ARTIFACT_DOWNLOAD_TTL_SECONDS, {
      download: String(row.download_file_name ?? "dexcalc-artifact"),
    });
  if (error || !data?.signedUrl) throw new Error("ARTIFACT_DOWNLOAD_LINK_FAILED");
  const userId = String(row.user_id);
  return {
    artifactId,
    previewUrl: row.preview_storage_path ? buildPreviewUrl(artifactId, userId) : null,
    downloadUrl: data.signedUrl,
    downloadExpiresInSeconds: ARTIFACT_DOWNLOAD_TTL_SECONDS,
    fileCount: Number(row.file_count ?? 1),
    byteSize: Number(row.byte_size ?? 0),
  };
}

async function existingArtifact(db: AdminDb, userId: string, runId: string, blockId: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await db.from("agent_artifacts").select("*")
    .eq("user_id", userId).eq("run_id", runId).eq("block_id", blockId).maybeSingle();
  if (error) throw new Error("ARTIFACT_IDEMPOTENCY_LOOKUP_FAILED");
  return isRecord(data) ? data : null;
}

async function persistWebsiteArtifact(args: {
  db: AdminDb; userId: string; threadId: string; runId: string; blockId: string; website: Record<string, unknown>;
}): Promise<SignedLinks> {
  const previous = await existingArtifact(args.db, args.userId, args.runId, args.blockId);
  if (previous) return createSignedLinks(args.db, previous);
  await assertOwnedThread(args.db, args.threadId, args.userId);

  const title = cleanDisplayName(String(args.website.title ?? "Website"), "Website");
  const description = String(args.website.description ?? "").slice(0, 1200);
  const entryFile = safeProjectPath(String(args.website.entryFile ?? "index.html"));
  const rawFiles = args.website.files;
  if (!Array.isArray(rawFiles) || rawFiles.length < 1 || rawFiles.length > MAX_WEBSITE_FILES) {
    throw new Error("ARTIFACT_FILE_COUNT_INVALID");
  }
  const seen = new Set<string>();
  const files: Array<{ path: string; contentType: string; content: string; bytes: Buffer }> = [];
  let total = 0;
  for (const item of rawFiles) {
    if (!isRecord(item) || typeof item.path !== "string" || typeof item.content !== "string"
      || typeof item.contentType !== "string") throw new Error("ARTIFACT_FILE_INVALID");
    const path = safeProjectPath(item.path);
    if (seen.has(path)) throw new Error("ARTIFACT_DUPLICATE_PATH");
    seen.add(path);
    const contentType = item.contentType.toLowerCase().trim();
    if (!ALLOWED_PROJECT_TYPES.has(contentType)) throw new Error("ARTIFACT_CONTENT_TYPE_NOT_ALLOWED");
    const bytes = Buffer.from(item.content, "utf8");
    total += bytes.length;
    if (bytes.length === 0 || bytes.length > MAX_SINGLE_FILE_BYTES || total > MAX_WEBSITE_SOURCE_BYTES) {
      throw new Error("ARTIFACT_SIZE_LIMIT_EXCEEDED");
    }
    files.push({ path, contentType, content: item.content, bytes });
  }
  const entry = files.find((item) => item.path === entryFile);
  if (!entry || entry.contentType !== "text/html" || !/\.html?$/i.test(entryFile)) {
    throw new Error("ARTIFACT_ENTRY_HTML_REQUIRED");
  }

  // The in-app preview is deliberately self-contained. The downloadable ZIP retains the full source project.
  const id = randomUUID();
  const prefix = `${args.userId}/${args.threadId}/${id}`;
  const previewPath = `${prefix}/preview.html`;
  const downloadPath = `${prefix}/source.zip`;
  const zipBytes = createStoredZip(files.map(({ path, bytes }) => ({ path, bytes })));
  const { error: previewError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(previewPath, entry.bytes, { contentType: "text/html; charset=utf-8", upsert: false, cacheControl: "3600" });
  if (previewError) throw new Error("ARTIFACT_PREVIEW_STORE_FAILED");
  const { error: zipError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(downloadPath, zipBytes, { contentType: "application/zip", upsert: false, cacheControl: "3600" });
  if (zipError) {
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([previewPath]);
    throw new Error("ARTIFACT_ZIP_STORE_FAILED");
  }
  const { data: row, error: insertError } = await args.db.from("agent_artifacts").insert({
    id, user_id: args.userId, thread_id: args.threadId, run_id: args.runId, block_id: args.blockId,
    artifact_type: "website", title, description, entry_file: entryFile,
    preview_storage_path: previewPath, download_storage_path: downloadPath,
    download_file_name: `${title.replace(/[^\p{L}\p{N}._-]/gu, "-").slice(0, 70) || "website"}-source.zip`,
    download_content_type: "application/zip", file_count: files.length,
    byte_size: total, status: "ready",
  }).select("*").single();
  if (insertError || !isRecord(row)) {
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([previewPath, downloadPath]);
    throw new Error("ARTIFACT_METADATA_STORE_FAILED");
  }
  return createSignedLinks(args.db, row);
}

async function persistFileArtifact(args: {
  db: AdminDb; userId: string; threadId: string; runId: string; blockId: string; file: Record<string, unknown>;
}): Promise<SignedLinks> {
  const previous = await existingArtifact(args.db, args.userId, args.runId, args.blockId);
  if (previous) return createSignedLinks(args.db, previous);
  await assertOwnedThread(args.db, args.threadId, args.userId);
  if (typeof args.file.content !== "string" || typeof args.file.fileName !== "string"
    || typeof args.file.contentType !== "string") throw new Error("ARTIFACT_FILE_INVALID");
  const fileName = cleanDisplayName(args.file.fileName, "download.txt");
  const contentType = args.file.contentType.toLowerCase().trim();
  if (!ALLOWED_DOWNLOAD_TYPES.has(contentType)) throw new Error("ARTIFACT_CONTENT_TYPE_NOT_ALLOWED");
  const bytes = Buffer.from(args.file.content, "utf8");
  if (!bytes.length || bytes.length > MAX_SINGLE_FILE_BYTES) throw new Error("ARTIFACT_SIZE_LIMIT_EXCEEDED");
  const id = randomUUID();
  const storagePath = `${args.userId}/${args.threadId}/${id}/${fileName}`;
  const { error: uploadError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(storagePath, bytes, { contentType, upsert: false, cacheControl: "3600" });
  if (uploadError) throw new Error("ARTIFACT_FILE_STORE_FAILED");
  const title = cleanDisplayName(String(args.file.title ?? fileName), fileName);
  const description = String(args.file.description ?? "").slice(0, 1200);
  const { data: row, error: insertError } = await args.db.from("agent_artifacts").insert({
    id, user_id: args.userId, thread_id: args.threadId, run_id: args.runId, block_id: args.blockId,
    artifact_type: "file", title, description, entry_file: fileName,
    preview_storage_path: null, download_storage_path: storagePath,
    download_file_name: fileName, download_content_type: contentType,
    file_count: 1, byte_size: bytes.length, status: "ready",
  }).select("*").single();
  if (insertError || !isRecord(row)) {
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([storagePath]);
    throw new Error("ARTIFACT_METADATA_STORE_FAILED");
  }
  return createSignedLinks(args.db, row);
}

function artifactFallback(block: Record<string, unknown>, message: string): void {
  block.fallbackText = message;
  if (isRecord(block.website)) {
    block.website = { ...block.website, files: [], artifactId: null, fileCount: 0, previewUrl: null, downloadUrl: null, downloadExpiresInSeconds: 0 };
  }
  if (isRecord(block.file)) {
    block.file = { ...block.file, content: "", artifactId: null, downloadUrl: null, byteSize: 0, downloadExpiresInSeconds: 0 };
  }
}

export async function materializeAgentResponseArtifacts(args: {
  db: AdminDb;
  userId: string;
  threadId: string;
  runId: string;
  response: Record<string, unknown>;
}): Promise<void> {
  const blocks = Array.isArray(args.response.blocks) ? args.response.blocks : [];
  for (const raw of blocks) {
    if (!isRecord(raw)) continue;
    const type = raw.type;
    try {
      if (type === "website_preview" && isRecord(raw.website)) {
        const links = await persistWebsiteArtifact({
          db: args.db, userId: args.userId, threadId: args.threadId,
          runId: args.runId, blockId: String(raw.id ?? randomUUID()), website: raw.website,
        });
        raw.website = {
          title: String(raw.website.title ?? "Website"),
          description: String(raw.website.description ?? ""),
          entryFile: String(raw.website.entryFile ?? "index.html"),
          files: [],
          artifactId: links.artifactId,
          fileCount: links.fileCount,
          previewUrl: links.previewUrl,
          downloadUrl: links.downloadUrl,
          downloadExpiresInSeconds: links.downloadExpiresInSeconds,
        };
      } else if (type === "file_artifact" && isRecord(raw.file)) {
        const links = await persistFileArtifact({
          db: args.db, userId: args.userId, threadId: args.threadId,
          runId: args.runId, blockId: String(raw.id ?? randomUUID()), file: raw.file,
        });
        raw.file = {
          title: String(raw.file.title ?? raw.file.fileName ?? "File"),
          description: String(raw.file.description ?? ""),
          fileName: String(raw.file.fileName ?? "download.txt"),
          contentType: String(raw.file.contentType ?? "text/plain"),
          content: "",
          artifactId: links.artifactId,
          downloadUrl: links.downloadUrl,
          byteSize: links.byteSize,
          downloadExpiresInSeconds: links.downloadExpiresInSeconds,
        };
      }
    } catch {
      artifactFallback(raw, type === "website_preview"
        ? "I created the website source, but couldn't save its private preview and download yet. Please try again."
        : "I created the file content, but couldn't prepare its secure download yet. Please try again.");
    }
  }
}

export async function resolveAgentArtifactLinks(
  db: AdminDb,
  userId: string,
  artifactId: string,
): Promise<SignedLinks> {
  const { data: row, error } = await db.from("agent_artifacts").select("*")
    .eq("id", artifactId).eq("user_id", userId).eq("status", "ready").maybeSingle();
  if (error) throw new Error("ARTIFACT_LOOKUP_FAILED");
  if (!isRecord(row)) throw new Error("ARTIFACT_NOT_FOUND");
  return createSignedLinks(db, row);
}

export async function loadAgentArtifactPreview(
  db: AdminDb,
  artifactId: string,
  token: string,
): Promise<string> {
  const claims = verifyPreviewToken(token, artifactId);
  const { data: row, error } = await db.from("agent_artifacts").select("preview_storage_path")
    .eq("id", artifactId).eq("user_id", claims.userId).eq("artifact_type", "website").eq("status", "ready")
    .maybeSingle();
  if (error) throw new Error("ARTIFACT_LOOKUP_FAILED");
  if (!isRecord(row) || typeof row.preview_storage_path !== "string") throw new Error("ARTIFACT_NOT_FOUND");
  const { data, error: downloadError } = await db.storage.from(AGENT_ARTIFACT_BUCKET).download(row.preview_storage_path);
  if (downloadError || !data) throw new Error("ARTIFACT_PREVIEW_NOT_FOUND");
  let html = await data.text();
  // Prevent generated content from overriding the sandbox base or injecting a second CSP meta tag.
  html = html.replace(/<base\b[^>]*>/gi, "").replace(/<meta\s+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");
  if (!/<html[\s>]/i.test(html)) html = `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`;
  return html;
}

export function setArtifactPreviewSecurityHeaders(res: {
  setHeader(name: string, value: string): unknown;
}): void {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src https: data: blob:; style-src 'unsafe-inline' https:; script-src 'unsafe-inline'; font-src https: data:; media-src https: data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
}

export function newArtifactAdminClient(): SupabaseClient {
  return createSupabaseAdminClient();
}
