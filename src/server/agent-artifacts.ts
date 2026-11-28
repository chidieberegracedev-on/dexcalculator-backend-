import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "./supabase-admin.js";
import { serverConfig } from "./config.js";
import {
  convertDownloadSource,
  parseCsvForPreview,
  parseSheetsJson,
} from "./agent-office-converters.js";

export const AGENT_ARTIFACT_BUCKET = "agent-artifacts";
export const ARTIFACT_PREVIEW_TTL_SECONDS = 10 * 60;
export const ARTIFACT_DOWNLOAD_TTL_SECONDS = 60 * 60;
const MAX_WEBSITE_FILES = 12;
const MAX_WEBSITE_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_BUNDLE_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_BUNDLE_FILE_BYTES = 5 * 1024 * 1024;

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
  ...ALLOWED_PROJECT_TYPES, "application/xml", "application/pdf",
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
  if (expected.length !== received.length || !timingSafeEqual(Uint8Array.from(expected), Uint8Array.from(received))) {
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
  return Buffer.concat([...localParts, ...centralParts, end].map((part) => Uint8Array.from(part)));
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

function previewAssetPath(entryFile: string, reference: string): string | null {
  const raw = reference.trim();
  if (!raw || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw)) return null;
  let pathname = raw.split(/[?#]/, 1)[0] ?? "";
  try { pathname = decodeURIComponent(pathname); } catch { return null; }
  pathname = pathname.replace(/\\/g, "/");
  const parts = pathname.startsWith("/") ? [] : entryFile.split("/").slice(0, -1);
  for (const part of pathname.replace(/^\/+/, "").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.length ? parts.join("/") : null;
}

function htmlAttribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp("\\b" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null;
}

function escapeHtmlAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function svgDataUrl(file: GeneratedFile): string {
  return "data:image/svg+xml;base64," + Buffer.from(file.content, "utf8").toString("base64");
}

/**
 * Build a standalone HTML preview. The source ZIP retains the original files;
 * the in-app preview inlines local CSS/JS and supported SVG assets so the
 * restrictive preview CSP does not need to allow arbitrary network requests.
 */
export function buildSelfContainedPreviewHtml(
  entryFile: string,
  files: GeneratedFile[],
): string {
  const byPath = new Map<string, GeneratedFile>();
  for (const file of files) byPath.set(file.path, file);
  const entry = byPath.get(entryFile);
  if (!entry || entry.contentType !== "text/html") throw new Error("ARTIFACT_ENTRY_HTML_REQUIRED");

  const rewriteCss = (css: string, fromFile: string): string => css.replace(
    /url\(\s*(?:(["'])(.*?)\1|([^)]*))\s*\)/gi,
    (whole, _quote: string | undefined, quoted: string | undefined, unquoted: string | undefined) => {
      const reference = String(quoted ?? unquoted ?? "").trim();
      if (!reference || /^(?:data:|blob:|#)/i.test(reference)) return whole;
      const path = previewAssetPath(fromFile, reference);
      const asset = path ? byPath.get(path) : undefined;
      if (asset?.contentType === "image/svg+xml") return "url(\"" + svgDataUrl(asset) + "\")";
      return 'url("")';
    },
  );

  let html = entry.content;

  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const rel = (htmlAttribute(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    if (!rel.includes("stylesheet")) return tag;
    const href = htmlAttribute(tag, "href");
    const path = href ? previewAssetPath(entryFile, href) : null;
    const stylesheet = path ? byPath.get(path) : undefined;
    if (!stylesheet || stylesheet.contentType !== "text/css") return "";
    const media = htmlAttribute(tag, "media");
    const mediaAttribute = media ? ' media="' + escapeHtmlAttribute(media) + '"' : "";
    const css = rewriteCss(stylesheet.content, stylesheet.path).replace(/<\/style/gi, "<\\/style");
    return "<style" + mediaAttribute + ">\n" + css + "\n</style>";
  });

  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, (tag) => {
    const src = htmlAttribute(tag, "src");
    if (!src) return tag;
    const path = previewAssetPath(entryFile, src);
    const script = path ? byPath.get(path) : undefined;
    if (!script || !["application/javascript", "text/javascript"].includes(script.contentType)) return "";
    const opening = tag.match(/^<script\b([^>]*)>/i)?.[1] ?? "";
    const attributes = opening.replace(/\s+src\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, "");
    const safeScript = script.content.replace(/<\/script/gi, "<\\/script");
    return "<script" + attributes + ">" + safeScript + "</script>";
  });

  html = html.replace(/<(?:img|source|image)\b[^>]*>/gi, (tag) => {
    for (const attribute of ["src", "href", "xlink:href"]) {
      const reference = htmlAttribute(tag, attribute);
      if (!reference || /^(?:data:|blob:|https?:|#)/i.test(reference)) continue;
      const path = previewAssetPath(entryFile, reference);
      const asset = path ? byPath.get(path) : undefined;
      if (asset?.contentType === "image/svg+xml") {
        const value = svgDataUrl(asset);
        return tag.replace(
          new RegExp("(\\b" + attribute + "\\s*=\\s*)(?:\"[^\"]*\"|'[^']*'|[^\\s>]+)", "i"),
          (_match, prefix: string) => prefix + "\"" + value + "\"",
        );
      }
    }
    return tag;
  });

  return html;
}

async function persistWebsiteArtifact(args: {
  db: AdminDb; userId: string; threadId: string; runId: string; blockId: string; website: Record<string, unknown>;
  mode?: "website" | "bundle";
  downloadFileName?: string;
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
    const perFileLimit = args.mode === "bundle" ? MAX_BUNDLE_FILE_BYTES : MAX_SINGLE_FILE_BYTES;
    const totalLimit = args.mode === "bundle" ? MAX_BUNDLE_SOURCE_BYTES : MAX_WEBSITE_SOURCE_BYTES;
    if (bytes.length === 0 || bytes.length > perFileLimit || total > totalLimit) {
      throw new Error("ARTIFACT_SIZE_LIMIT_EXCEEDED");
    }
    files.push({ path, contentType, content: item.content, bytes });
  }
  const entry = files.find((item) => item.path === entryFile);
  if (!entry || entry.contentType !== "text/html" || !/\.html?$/i.test(entryFile)) {
    throw new Error("ARTIFACT_ENTRY_HTML_REQUIRED");
  }

  const { data: assistantMessage, error: messageError } = await args.db.from("agent_messages")
    .select("id").eq("run_id", args.runId).eq("user_id", args.userId)
    .eq("role", "assistant").eq("is_hidden", false).order("seq", { ascending: true }).limit(1).maybeSingle();
  if (messageError) throw new Error("ARTIFACT_MESSAGE_LOOKUP_FAILED");

  const fallbackDownloadName = `${title.replace(/[^\\p{L}\\p{N}._-]/gu, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "website"}-source.zip`;
  const requestedDownloadName = args.downloadFileName
    ? cleanDisplayName(args.downloadFileName, fallbackDownloadName) : fallbackDownloadName;
  const downloadFileName = requestedDownloadName.toLowerCase().endsWith(".zip")
    ? requestedDownloadName : `${requestedDownloadName}.zip`;
  const { data: previousVersion, error: versionError } = await args.db.from("agent_artifacts")
    .select("version").eq("user_id", args.userId).eq("thread_id", args.threadId)
    .eq("artifact_type", "website").eq("download_file_name", downloadFileName)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  if (versionError) throw new Error("ARTIFACT_VERSION_LOOKUP_FAILED");
  const version = Math.max(1, Number(previousVersion?.version ?? 0) + 1);

  // The in-app preview is deliberately self-contained. The downloadable ZIP retains the full source project.
  const id = randomUUID();
  const prefix = `${args.userId}/${args.threadId}/${id}`;
  const previewPath = `${prefix}/preview.html`;
  const downloadPath = `${prefix}/source.zip`;
  const zipBytes = createStoredZip(files.map(({ path, bytes }) => ({ path, bytes })));
  const previewHtml = buildSelfContainedPreviewHtml(entryFile, files);
  const previewBytes = Buffer.from(previewHtml, "utf8");
  const { error: previewError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(previewPath, previewBytes, { contentType: "text/html", upsert: false, cacheControl: "3600" });
  if (previewError) throw new Error("ARTIFACT_PREVIEW_STORE_FAILED");
  const { error: zipError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(downloadPath, zipBytes, { contentType: "application/zip", upsert: false, cacheControl: "3600" });
  if (zipError) {
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([previewPath]);
    throw new Error("ARTIFACT_ZIP_STORE_FAILED");
  }
  const { data: row, error: insertError } = await args.db.from("agent_artifacts").insert({
    id, user_id: args.userId, thread_id: args.threadId, run_id: args.runId, block_id: args.blockId,
    message_id: typeof assistantMessage?.id === "string" ? assistantMessage.id : null,
    artifact_type: "website", title, description, entry_file: entryFile,
    preview_storage_path: previewPath, download_storage_path: downloadPath,
    download_file_name: downloadFileName,
    download_content_type: "application/zip", file_count: files.length,
    byte_size: total, version, status: "ready",
  }).select("*").single();
  if (insertError || !isRecord(row)) {
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([previewPath, downloadPath]);
    throw new Error("ARTIFACT_METADATA_STORE_FAILED");
  }

  const uploadedSourcePaths: string[] = [];
  const sourceRows: Array<Record<string, unknown>> = [];
  for (const file of files) {
    const storagePath = `${prefix}/files/${file.path}`;
    const { error: sourceError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
      .upload(storagePath, file.bytes, { contentType: file.contentType, upsert: false, cacheControl: "3600" });
    if (sourceError) {
      await args.db.from("agent_artifacts").delete().eq("id", id);
      await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([previewPath, downloadPath, ...uploadedSourcePaths]);
      throw new Error("ARTIFACT_SOURCE_FILE_STORE_FAILED");
    }
    uploadedSourcePaths.push(storagePath);
    sourceRows.push({
      artifact_id: id, user_id: args.userId, relative_path: file.path,
      file_name: file.path.split("/").pop() ?? file.path,
      content_type: file.contentType, byte_size: file.bytes.byteLength, storage_path: storagePath,
    });
  }
  const { error: sourceMetadataError } = await args.db.from("agent_artifact_files").insert(sourceRows);
  if (sourceMetadataError) {
    await args.db.from("agent_artifacts").delete().eq("id", id);
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([previewPath, downloadPath, ...uploadedSourcePaths]);
    throw new Error("ARTIFACT_SOURCE_METADATA_STORE_FAILED");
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
  if (!ALLOWED_DOWNLOAD_TYPES.has(contentType)
    && ![
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ].includes(contentType)) throw new Error("ARTIFACT_CONTENT_TYPE_NOT_ALLOWED");
  const encoding = args.file.encoding === "base64" ? "base64" : "utf8";
  const bytes = Buffer.from(args.file.content, encoding);
  if (!bytes.length || bytes.length > MAX_SINGLE_FILE_BYTES) throw new Error("ARTIFACT_SIZE_LIMIT_EXCEEDED");

  const format = typeof args.file.format === "string" ? args.file.format : null;
  const sourceFormat = typeof args.file.sourceFormat === "string" ? args.file.sourceFormat : null;
  const sourceContent = typeof args.file.sourceContent === "string" ? args.file.sourceContent : null;
  const previewKind = typeof args.file.previewKind === "string" ? args.file.previewKind : null;
  const { data: assistantMessage, error: messageError } = await args.db.from("agent_messages")
    .select("id").eq("run_id", args.runId).eq("user_id", args.userId)
    .eq("role", "assistant").eq("is_hidden", false).order("seq", { ascending: true }).limit(1).maybeSingle();
  if (messageError) throw new Error("ARTIFACT_MESSAGE_LOOKUP_FAILED");

  const { data: previousVersion, error: versionError } = await args.db.from("agent_artifacts")
    .select("version").eq("user_id", args.userId).eq("thread_id", args.threadId)
    .eq("artifact_type", "file").eq("download_file_name", fileName)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  if (versionError) throw new Error("ARTIFACT_VERSION_LOOKUP_FAILED");
  const version = Math.max(1, Number(previousVersion?.version ?? 0) + 1);

  const id = randomUUID();
  const storagePath = `${args.userId}/${args.threadId}/${id}/${fileName}`;
  const { error: uploadError } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(storagePath, bytes, { contentType, upsert: false, cacheControl: "3600" });
  if (uploadError) throw new Error("ARTIFACT_FILE_STORE_FAILED");
  const title = cleanDisplayName(String(args.file.title ?? fileName), fileName);
  const description = String(args.file.description ?? "").slice(0, 1200);
  const { data: row, error: insertError } = await args.db.from("agent_artifacts").insert({
    id, user_id: args.userId, thread_id: args.threadId, run_id: args.runId, block_id: args.blockId,
    message_id: typeof assistantMessage?.id === "string" ? assistantMessage.id : null,
    artifact_type: "file", title, description, entry_file: fileName,
    preview_storage_path: null, download_storage_path: storagePath,
    download_file_name: fileName, download_content_type: contentType,
    file_count: 1, byte_size: bytes.length, format, source_format: sourceFormat,
    source_content: sourceContent, preview_kind: previewKind, version, status: "ready",
  }).select("*").single();
  if (insertError || !isRecord(row)) {
    await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove([storagePath]);
    throw new Error("ARTIFACT_METADATA_STORE_FAILED");
  }
  return createSignedLinks(args.db, row);
}

function formatArtifactSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function artifactFallback(block: Record<string, unknown>, message: string): void {
  block.fallbackText = message;
  if (block.type === "website") {
    block.html = "";
    if (Array.isArray(block.files)) block.files = block.files.filter(isRecord).map((file) => ({ ...file, content: "" }));
    block.artifactId = null; block.previewUrl = null; block.downloadUrl = null;
    block.fileCount = 0; block.byteSize = 0; block.downloadExpiresInSeconds = 0;
  }
  if (block.type === "download") {
    block.content = ""; block.url = null; block.artifactId = null; block.downloadUrl = null;
    block.byteSize = 0; block.downloadExpiresInSeconds = 0;
  }
  if (block.type === "bundle") {
    if (Array.isArray(block.files)) block.files = block.files.filter(isRecord).map((file) => ({ ...file, content: "" }));
    block.artifactId = null; block.previewUrl = null; block.downloadUrl = null;
    block.fileCount = 0; block.byteSize = 0; block.downloadExpiresInSeconds = 0;
  }
  if (isRecord(block.website)) {
    block.website = { ...block.website, files: [], artifactId: null, fileCount: 0, previewUrl: null, downloadUrl: null, downloadExpiresInSeconds: 0 };
  }
  if (isRecord(block.file)) {
    block.file = { ...block.file, content: "", artifactId: null, downloadUrl: null, byteSize: 0, downloadExpiresInSeconds: 0 };
  }
}

function canonicalWebsiteFiles(rawFiles: unknown): Array<{ path: string; contentType: string; content: string }> {
  if (!Array.isArray(rawFiles)) return [];
  return rawFiles.map((item) => {
    if (!isRecord(item)) throw new Error("ARTIFACT_FILE_INVALID");
    const contentType = typeof item.mime === "string" ? item.mime : item.contentType;
    if (typeof item.path !== "string" || typeof contentType !== "string" || typeof item.content !== "string") {
      throw new Error("ARTIFACT_FILE_INVALID");
    }
    return { path: item.path, contentType, content: item.content };
  });
}

function artifactManifest(files: Array<{ path: string; contentType: string; content: string }>): Array<Record<string, unknown>> {
  return files.map((file) => ({
    path: file.path,
    mime: file.contentType,
    byteSize: Buffer.byteLength(file.content, "utf8"),
    content: "",
  }));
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
      if (type === "website" || type === "bundle") {
        const entryFile = typeof raw.entryFile === "string" ? raw.entryFile
          : typeof raw.entry === "string" ? raw.entry : "index.html";
        let websiteFiles = canonicalWebsiteFiles(raw.files);
        if (type === "website") {
          if (typeof raw.html !== "string" || !raw.html.trim()) throw new Error("ARTIFACT_HTML_INVALID");
          const duplicateEntry = websiteFiles.find((file) => file.path === entryFile);
          if (duplicateEntry && duplicateEntry.content !== raw.html) throw new Error("ARTIFACT_ENTRY_CONFLICT");
          websiteFiles = websiteFiles.filter((file) => file.path !== entryFile);
          websiteFiles.unshift({ path: entryFile, contentType: "text/html", content: raw.html });
        } else if (!websiteFiles.some((file) => file.path === entryFile)) {
          throw new Error("ARTIFACT_ENTRY_HTML_REQUIRED");
        }

        const links = await persistWebsiteArtifact({
          db: args.db, userId: args.userId, threadId: args.threadId,
          runId: args.runId, blockId: String(raw.id ?? randomUUID()),
          mode: type === "bundle" ? "bundle" : "website",
          downloadFileName: type === "bundle" && typeof raw.name === "string" ? raw.name : undefined,
          website: {
            title: String(raw.title ?? raw.name ?? "Website"),
            description: String(raw.description ?? ""),
            entryFile,
            files: websiteFiles,
          },
        });
        const manifest = artifactManifest(websiteFiles);
        if (type === "website") {
          raw.html = "";
          raw.files = manifest;
        } else {
          raw.files = websiteFiles.map((file) => ({
            path: file.path,
            mime: file.contentType,
            size: formatArtifactSize(Buffer.byteLength(file.content, "utf8")),
            byteSize: Buffer.byteLength(file.content, "utf8"),
            content: "",
          }));
        }
        raw.artifactId = links.artifactId;
        raw.previewUrl = links.previewUrl;
        raw.downloadUrl = links.downloadUrl;
        raw.fileCount = links.fileCount;
        raw.byteSize = links.byteSize;
        raw.downloadExpiresInSeconds = links.downloadExpiresInSeconds;
      } else if (type === "download") {
        if (typeof raw.content !== "string" || !raw.content.length
          || typeof raw.format !== "string" || typeof raw.sourceFormat !== "string") {
          throw new Error("ARTIFACT_FORMAT_SOURCE_REQUIRED");
        }
        const conversion = convertDownloadSource({
          format: raw.format,
          sourceFormat: raw.sourceFormat,
          content: raw.content,
          title: String(raw.title ?? raw.name ?? "File"),
          fileName: String(raw.name ?? "download"),
        });
        const links = await persistFileArtifact({
          db: args.db, userId: args.userId, threadId: args.threadId,
          runId: args.runId, blockId: String(raw.id ?? randomUUID()),
          file: {
            title: String(raw.title ?? raw.name ?? "File"),
            description: typeof raw.description === "string" ? raw.description : "",
            fileName: conversion.fileName,
            contentType: conversion.mimeType,
            encoding: "base64",
            content: conversion.bytes.toString("base64"),
            format: conversion.format,
            sourceFormat: conversion.sourceFormat,
            sourceContent: conversion.sourceContent,
            previewKind: conversion.previewKind,
          },
        });
        raw.name = conversion.fileName;
        raw.mime = conversion.mimeType;
        raw.format = conversion.format;
        raw.sourceFormat = conversion.sourceFormat;
        raw.content = "";
        raw.url = null;
        raw.encoding = "utf8";
        raw.size = formatArtifactSize(links.byteSize);
        raw.artifactId = links.artifactId;
        raw.downloadUrl = links.downloadUrl;
        raw.byteSize = links.byteSize;
        raw.downloadExpiresInSeconds = links.downloadExpiresInSeconds;
      } else if (type === "website_preview" && isRecord(raw.website)) {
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
    } catch (error) {
      const failure = error instanceof Error ? error.message : "ARTIFACT_MATERIALIZATION_FAILED";
      const label = type === "website" || type === "website_preview" ? "website preview"
        : type === "bundle" ? "project bundle" : "file download";
      if (type === "download") {
        const blockId = String(raw.id ?? randomUUID());
        for (const key of Object.keys(raw)) delete raw[key];
        Object.assign(raw, {
          id: blockId,
          type: "error_card",
          title: "Could not create this file",
          error: {
            code: failure.startsWith("ARTIFACT_") ? failure : "ARTIFACT_CONVERSION_FAILED",
            message: "The requested file could not be converted safely. Check the source format and try again.",
            recoverable: true,
            retryLabel: "Try again",
            relatedOperationId: null,
          },
          fallbackText: "No file was saved. The source did not pass artifact conversion validation.",
        });
      } else {
        artifactFallback(raw, `I prepared the ${label} source, but couldn't save its private artifact yet. Please try again.`);
      }
    }
  }
}

export async function resolveAgentArtifactTypedPreview(
  db: AdminDb,
  userId: string,
  artifactId: string,
): Promise<Record<string, unknown>> {
  const { data: row, error } = await db.from("agent_artifacts").select("*")
    .eq("id", artifactId).eq("user_id", userId).eq("status", "ready").maybeSingle();
  if (error) throw new Error("ARTIFACT_LOOKUP_FAILED");
  if (!isRecord(row)) throw new Error("ARTIFACT_NOT_FOUND");
  const links = await createSignedLinks(db, row);
  if (row.artifact_type === "website") {
    return {
      artifactId, kind: "website", format: "website", title: String(row.title),
      fileName: String(row.download_file_name), mimeType: String(row.download_content_type),
      byteSize: Number(row.byte_size), version: Number(row.version ?? 1),
      previewUrl: links.previewUrl, downloadUrl: links.downloadUrl,
      downloadExpiresInSeconds: links.downloadExpiresInSeconds,
    };
  }
  const fileName = String(row.download_file_name ?? "download");
  const format = typeof row.format === "string" ? row.format
    : (fileName.split(".").pop() ?? "txt").toLowerCase();
  const sourceFormat = typeof row.source_format === "string" ? row.source_format : null;
  let sourceContent = typeof row.source_content === "string" ? row.source_content : null;
  const mimeType = String(row.download_content_type ?? "application/octet-stream");
  if (sourceContent === null && ["text/plain","text/markdown","text/csv","application/json","text/html"].includes(mimeType)) {
    const { data, error: sourceError } = await db.storage.from(AGENT_ARTIFACT_BUCKET)
      .download(String(row.download_storage_path));
    if (!sourceError && data) sourceContent = await data.text();
  }

  const inferredKind = typeof row.preview_kind === "string" ? row.preview_kind
    : format === "pdf" ? "pdf"
    : format === "md" || format === "docx" ? "markdown"
    : format === "csv" || format === "xlsx" ? "table"
    : format === "json" || format === "html" ? "code" : "text";
  const preview: Record<string, unknown> = {
    artifactId, kind: inferredKind, format, sourceFormat,
    title: String(row.title ?? fileName), fileName, mimeType,
    byteSize: Number(row.byte_size ?? 0), version: Number(row.version ?? 1),
    createdAt: String(row.created_at), downloadUrl: links.downloadUrl,
    downloadExpiresInSeconds: links.downloadExpiresInSeconds,
  };
  if (inferredKind === "pdf") {
    preview.url = links.downloadUrl;
  } else if (inferredKind === "table" && sourceContent !== null) {
    if (format === "xlsx") {
      const sheets = parseSheetsJson(sourceContent);
      preview.sheets = sheets.map(sheet => ({
        name: sheet.name, headers: sheet.headers, rowCount: sheet.rows.length,
        rows: sheet.rows.slice(0, 50),
      }));
    } else {
      const csv = parseCsvForPreview(sourceContent);
      preview.sheets = [{
        name: "CSV", headers: csv.headers, rowCount: csv.rows.length,
        rows: csv.rows.slice(0, 50),
      }];
    }
    preview.source = sourceContent;
  } else {
    // HTML is source/code in the viewer; it is never executed by this endpoint.
    preview.content = sourceContent ?? "";
  }
  return preview;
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

export async function resolveAgentArtifactFileLink(
  db: AdminDb,
  userId: string,
  artifactId: string,
  relativePath: string,
): Promise<{ fileName: string; contentType: string; byteSize: number; downloadUrl: string; expiresInSeconds: number }> {
  const path = safeProjectPath(relativePath);
  const { data: parent, error: parentError } = await db.from("agent_artifacts")
    .select("id").eq("id", artifactId).eq("user_id", userId).eq("status", "ready").maybeSingle();
  if (parentError) throw new Error("ARTIFACT_LOOKUP_FAILED");
  if (!isRecord(parent)) throw new Error("ARTIFACT_NOT_FOUND");
  const { data: file, error } = await db.from("agent_artifact_files")
    .select("file_name,content_type,byte_size,storage_path")
    .eq("artifact_id", artifactId).eq("user_id", userId).eq("relative_path", path).maybeSingle();
  if (error) throw new Error("ARTIFACT_FILE_LOOKUP_FAILED");
  if (!isRecord(file)) throw new Error("ARTIFACT_FILE_NOT_FOUND");
  const { data: signed, error: signedError } = await db.storage.from(AGENT_ARTIFACT_BUCKET)
    .createSignedUrl(String(file.storage_path), ARTIFACT_DOWNLOAD_TTL_SECONDS, { download: String(file.file_name) });
  if (signedError || !signed?.signedUrl) throw new Error("ARTIFACT_FILE_SIGNED_URL_FAILED");
  return {
    fileName: String(file.file_name),
    contentType: String(file.content_type),
    byteSize: Number(file.byte_size),
    downloadUrl: signed.signedUrl,
    expiresInSeconds: ARTIFACT_DOWNLOAD_TTL_SECONDS,
  };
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
  // Remove generated base/CSP overrides, then apply a restrictive CSP both in the
  // response header and document. No remote network assets, forms, frames or storage.
  html = html.replace(/<base\b[^>]*>/gi, "")
    .replace(/<meta\s+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  if (!/<html[\s>]/i.test(html)) {
    html = `<!doctype html><html><head><meta charset="utf-8">${meta}</head><body>${html}</body></html>`;
  } else if (/<head[\s>]/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, (tag) => tag + meta);
  } else {
    html = html.replace(/<html([^>]*)>/i, (tag) => tag + `<head>${meta}</head>`);
  }
  return html;
}

export function setArtifactPreviewSecurityHeaders(res: {
  setHeader(name: string, value: string): unknown;
}): void {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox allow-scripts");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
}

export function newArtifactAdminClient(): AdminDb {
  return createSupabaseAdminClient();
}


export async function stageAgentBuildFile(args: {
  db: AdminDb;
  userId: string;
  threadId: string;
  runId: string;
  path: string;
  contentType: string;
  content: string;
}): Promise<{ path: string; byteSize: number }> {
  const relativePath = safeProjectPath(args.path);
  const contentType = args.contentType.toLowerCase().trim();
  if (!ALLOWED_DOWNLOAD_TYPES.has(contentType)) throw new Error("ARTIFACT_CONTENT_TYPE_NOT_ALLOWED");
  const bytes = Buffer.from(args.content, "utf8");
  if (!bytes.length || bytes.length > MAX_BUNDLE_FILE_BYTES) throw new Error("ARTIFACT_SIZE_LIMIT_EXCEEDED");
  const storagePath = `${args.userId}/${args.threadId}/${args.runId}/build/${relativePath}`;
  const { error } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET)
    .upload(storagePath, bytes, {
      contentType,
      upsert: true,
      cacheControl: "0",
    });
  if (error) throw new Error("AGENT_BUILD_STAGE_STORE_FAILED");
  return { path: relativePath, byteSize: bytes.byteLength };
}

export async function loadStagedAgentBuildFiles(args: {
  db: AdminDb;
  userId: string;
  threadId: string;
  runId: string;
  paths: string[];
}): Promise<Array<{ path: string; content: string }>> {
  const result: Array<{ path: string; content: string }> = [];
  for (const value of args.paths) {
    const path = safeProjectPath(value);
    const storagePath = `${args.userId}/${args.threadId}/${args.runId}/build/${path}`;
    const { data, error } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET).download(storagePath);
    if (error || !data) throw new Error("AGENT_BUILD_STAGE_READ_FAILED");
    result.push({ path, content: await data.text() });
  }
  return result;
}

export async function discardStagedAgentBuildFiles(args: {
  db: AdminDb;
  userId: string;
  threadId: string;
  runId: string;
  paths: string[];
}): Promise<void> {
  if (!args.paths.length) return;
  const storagePaths = args.paths.map((value) => {
    const path = safeProjectPath(value);
    return `${args.userId}/${args.threadId}/${args.runId}/build/${path}`;
  });
  const { error } = await args.db.storage.from(AGENT_ARTIFACT_BUCKET).remove(storagePaths);
  if (error) throw new Error("AGENT_BUILD_STAGE_CLEANUP_FAILED");
}
