import { randomUUID } from "node:crypto";
export type AgentBuildOutputType = "website" | "bundle" | "download" | "pdf";

export interface AgentBuildPlannedFile {
  path: string;
  contentType: string;
  purpose: string;
}

export interface AgentBuildPlan {
  outputType: AgentBuildOutputType;
  title: string;
  description: string;
  entryFile: string;
  files: AgentBuildPlannedFile[];
}

const PROJECT_CONTENT_TYPES = new Set([
  "text/html", "text/css", "application/javascript", "text/javascript",
  "application/json", "text/plain", "text/markdown", "text/csv", "image/svg+xml",
]);
const DOWNLOAD_CONTENT_TYPES = new Set([...PROJECT_CONTENT_TYPES, "application/xml"]);
const MAX_FILES = 12;
const MAX_PATH_LENGTH = 180;
const MAX_PURPOSE_LENGTH = 500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeBuildPath(value: string): string {
  const normalized = value.trim().replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || /^[a-z]+:/i.test(normalized)
    || normalized.includes("\u0000") || normalized.length > MAX_PATH_LENGTH
    || normalized.split("/").some((part) => !part || part === "." || part === ".."
      || part.startsWith("."))) {
    throw new Error("AGENT_BUILD_PATH_INVALID");
  }
  return normalized;
}

export function validateAgentBuildPlan(value: unknown): AgentBuildPlan {
  if (!isRecord(value)
    || !["website", "bundle", "download", "pdf"].includes(String(value.outputType))
    || typeof value.title !== "string"
    || typeof value.description !== "string"
    || typeof value.entryFile !== "string"
    || !Array.isArray(value.files)) {
    throw new Error("AGENT_BUILD_PLAN_INVALID");
  }

  const outputType = value.outputType as AgentBuildOutputType;
  const title = value.title.trim().slice(0, 120);
  const description = value.description.trim().slice(0, 1200);
  if (!title || value.files.length < 1 || value.files.length > MAX_FILES) {
    throw new Error("AGENT_BUILD_PLAN_LIMIT_INVALID");
  }

  const entryFile = normalizeBuildPath(value.entryFile);
  const seen = new Set<string>();
  const files: AgentBuildPlannedFile[] = value.files.map((item) => {
    if (!isRecord(item) || typeof item.path !== "string"
      || typeof item.contentType !== "string" || typeof item.purpose !== "string") {
      throw new Error("AGENT_BUILD_PLAN_FILE_INVALID");
    }
    const path = normalizeBuildPath(item.path);
    const contentType = item.contentType.toLowerCase().trim();
    const purpose = item.purpose.trim().slice(0, MAX_PURPOSE_LENGTH);
    if (!purpose || seen.has(path)
      || !(outputType === "download" ? DOWNLOAD_CONTENT_TYPES : PROJECT_CONTENT_TYPES).has(contentType)) {
      throw new Error("AGENT_BUILD_PLAN_FILE_INVALID");
    }
    seen.add(path);
    return { path, contentType, purpose };
  });

  const entry = files.find((file) => file.path === entryFile);
  if (!entry) throw new Error("AGENT_BUILD_ENTRY_FILE_MISSING");
  if (outputType === "download") {
    if (files.length !== 1) throw new Error("AGENT_BUILD_DOWNLOAD_MUST_HAVE_ONE_FILE");
  } else if (outputType === "pdf") {
    if (files.length !== 1 || !["text/markdown", "text/plain"].includes(entry.contentType)
      || !/\.(?:md|markdown|txt)$/i.test(entryFile)) {
      throw new Error("AGENT_BUILD_PDF_SOURCE_REQUIRED");
    }
  } else if (!/\.html?$/i.test(entryFile) || entry.contentType !== "text/html") {
    throw new Error("AGENT_BUILD_ENTRY_HTML_REQUIRED");
  }

  return { outputType, title, description, entryFile, files };
}

/**
 * Parse one marker-delimited file only after its stream has completed.
 * The caller separately verifies the provider's final response status.
 */
export function parseAgentBuildFileOutput(
  source: string,
  expectedPath: string,
): string {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const firstLineEnd = text.indexOf("\n");
  if (firstLineEnd < 0) throw new Error("AGENT_BUILD_FILE_MARKER_MISSING");
  const marker = text.slice(0, firstLineEnd).trim();
  const match = /^===FILE (.+)===$/.exec(marker);
  if (!match) throw new Error("AGENT_BUILD_FILE_MARKER_INVALID");
  const path = normalizeBuildPath(match[1] ?? "");
  if (path !== expectedPath) throw new Error("AGENT_BUILD_FILE_PATH_MISMATCH");
  if (/^===FILE .+===$/m.test(text.slice(firstLineEnd + 1))) {
    throw new Error("AGENT_BUILD_UNEXPECTED_EXTRA_FILE");
  }
  const content = text.slice(firstLineEnd + 1).replace(/^\n/, "");
  if (!content.trim()) throw new Error("AGENT_BUILD_FILE_EMPTY");
  if (Buffer.byteLength(content, "utf8") > 5 * 1024 * 1024) {
    throw new Error("AGENT_BUILD_FILE_TOO_LARGE");
  }
  return content;
}

export function createAgentBuildStructuredResponse(
  plan: AgentBuildPlan,
  generatedFiles: Array<AgentBuildPlannedFile & { content: string }>,
  stableBlockId?: string,
  options: { revision?: boolean } = {},
): Record<string, unknown> {
  const revisionNote = " This is a new version; the earlier one is still in your chat.";
  if (generatedFiles.length !== plan.files.length) throw new Error("AGENT_BUILD_FILE_SET_MISMATCH");
  const expected = new Map(plan.files.map((file) => [file.path, file.contentType]));
  const seen = new Set<string>();
  let totalBytes = 0;
  for (const file of generatedFiles) {
    if (!expected.has(file.path) || expected.get(file.path) !== file.contentType
      || seen.has(file.path) || typeof file.content !== "string") {
      throw new Error("AGENT_BUILD_FILE_SET_MISMATCH");
    }
    seen.add(file.path);
    const byteSize = Buffer.byteLength(file.content, "utf8");
    const fileLimit = plan.outputType === "bundle" ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
    if (byteSize < 1 || byteSize > fileLimit) throw new Error("AGENT_BUILD_FILE_SIZE_LIMIT");
    totalBytes += byteSize;
  }
  if (seen.size !== expected.size) throw new Error("AGENT_BUILD_FILE_SET_MISMATCH");
  const totalLimit = plan.outputType === "bundle" ? 10 * 1024 * 1024 : 2 * 1024 * 1024;
  if (totalBytes > totalLimit) throw new Error("AGENT_BUILD_TOTAL_SIZE_LIMIT");

  const entry = generatedFiles.find((file) => file.path === plan.entryFile);
  if (!entry) throw new Error("AGENT_BUILD_ENTRY_FILE_MISSING");

  const blockId = stableBlockId ?? randomUUID();
  if (plan.outputType === "pdf") {
    // Hand the markdown source to the backend materializer (same path as every other download):
    // it validates, renders the PDF, stores a private artifact and returns a signed download link.
    // Never ship raw PDF bytes through the model-repair path: a truncated base64 string reads as "incomplete".
    const baseName = plan.title.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64) || "dexcalc-document";
    return {
      summaryText: options.revision
        ? "I updated your PDF, " + plan.title + "." + revisionNote
        : "Your PDF, " + plan.title + ", is ready to download.",
      blocks: [{
        id: blockId,
        type: "download",
        title: plan.title,
        fallbackText: null,
        name: baseName + ".pdf",
        format: "pdf",
        sourceFormat: "markdown",
        mime: "application/pdf",
        size: "",
        content: entry.content,
        encoding: "utf8",
        url: null,
        artifactId: null,
        downloadUrl: null,
        byteSize: 0,
        downloadExpiresInSeconds: 0,
      }],
    };
  }

  if (plan.outputType === "download") {
    const extension = (entry.path.split(".").pop() ?? "").toLowerCase();
    const formatByExtension: Record<string, {format: string; sourceFormat: string; mime: string}> = {
      md: {format:"md",sourceFormat:"markdown",mime:"text/markdown"},
      markdown: {format:"md",sourceFormat:"markdown",mime:"text/markdown"},
      txt: {format:"txt",sourceFormat:"plain",mime:"text/plain"},
      csv: {format:"csv",sourceFormat:"csv",mime:"text/csv"},
      json: {format:"json",sourceFormat:"json",mime:"application/json"},
      html: {format:"html",sourceFormat:"html",mime:"text/html"},
      htm: {format:"html",sourceFormat:"html",mime:"text/html"},
      pdf: {format:"pdf",sourceFormat:"markdown",mime:"application/pdf"},
      docx: {format:"docx",sourceFormat:"markdown",mime:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
      xlsx: {format:"xlsx",sourceFormat:"sheets_json",mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
      pptx: {format:"pptx",sourceFormat:"slides_json",mime:"application/vnd.openxmlformats-officedocument.presentationml.presentation"},
    };
    const mapped = formatByExtension[extension]
      ?? (entry.contentType === "text/markdown" ? formatByExtension.md
        : entry.contentType === "text/plain" ? formatByExtension.txt
        : entry.contentType === "text/csv" ? formatByExtension.csv
        : entry.contentType === "application/json" ? formatByExtension.json
        : entry.contentType === "text/html" ? formatByExtension.html : null);
    if (!mapped) throw new Error("AGENT_BUILD_DOWNLOAD_FORMAT_UNSUPPORTED");
    return {
      summaryText: `Your file source, ${plan.title}, is prepared. The backend is materializing the requested download.`,
      blocks: [{
        id: blockId,
        type: "download",
        title: plan.title,
        fallbackText: null,
        name: entry.path.split("/").pop() ?? entry.path,
        format: mapped.format,
        sourceFormat: mapped.sourceFormat,
        mime: mapped.mime,
        size: "",
        content: entry.content,
        encoding: "utf8",
        url: null,
        artifactId: null,
        downloadUrl: null,
        byteSize: 0,
        downloadExpiresInSeconds: 0,
      }],
    };
  }

  if (plan.outputType === "bundle") {
    return {
      summaryText: options.revision ? `I updated your project bundle, ${plan.title}.${revisionNote}` : `Your project bundle, ${plan.title}, is ready.`,
      blocks: [{
        id: blockId,
        type: "bundle",
        title: plan.title,
        fallbackText: null,
        name: plan.title,
        entry: plan.entryFile,
        files: generatedFiles.map((file) => ({
          path: file.path,
          mime: file.contentType,
          size: `${Buffer.byteLength(file.content, "utf8")} B`,
          content: file.content,
        })),
        artifactId: null,
        previewUrl: null,
        downloadUrl: null,
        fileCount: 0,
        byteSize: 0,
        downloadExpiresInSeconds: 0,
      }],
    };
  }

  return {
    summaryText: options.revision
      ? `I updated your website, ${plan.title}.${revisionNote} Open the new card to preview it.`
      : `Your website, ${plan.title}, is ready. Open it to preview the page or download its source.`,
    blocks: [{
      id: blockId,
      type: "website",
      title: plan.title,
      fallbackText: null,
      description: plan.description,
      html: entry.content,
      entryFile: plan.entryFile,
      files: generatedFiles.filter((file) => file.path !== plan.entryFile).map((file) => ({
        path: file.path,
        mime: file.contentType,
        content: file.content,
      })),
      devices: ["phone", "tablet", "desktop"],
      height: null,
      artifactId: null,
      previewUrl: null,
      downloadUrl: null,
      fileCount: 0,
      byteSize: 0,
      downloadExpiresInSeconds: 0,
    }],
  };
}
