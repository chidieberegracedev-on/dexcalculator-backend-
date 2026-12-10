import type { SupabaseClient } from "@supabase/supabase-js";
import { AGENT_ARTIFACT_BUCKET } from "./agent-artifacts.js";
import { validateAgentBuildPlan, type AgentBuildPlan, type AgentBuildOutputType } from "./agent-build.js";

export interface EditableArtifactFile {
  path: string;
  contentType: string;
  content: string;
}

export interface EditableArtifact {
  artifactId: string;
  title: string;
  version: number;
  outputType: AgentBuildOutputType;
  entryFile: string;
  files: EditableArtifactFile[];
}

const MAX_EDIT_FILES = 12;
const MAX_EDIT_FILE_CHARS = 120_000;
const MAX_EDIT_TOTAL_CHARS = 200_000;

const EDIT_VERB = /\b(change|make|add|remove|delete|update|fix|replace|rewrite|redo|improve|adjust|translate|rename|shorten|lengthen|enlarge|swap|turn|switch|convert|restyle|redesign|tweak|edit|include|put|set|use|move|resize|bold|centre|center)\b/i;
const ARTIFACT_REFERENCE = /\b(it|this|that|the (page|site|website|pdf|file|document|doc|design|landing page|download|layout|header|footer|hero|menu|button|buttons|section|sections|colou?rs?|theme|font|fonts|text|title|logo|background|image|images|picture|pictures|form|navbar|nav|links?)|theme|dark mode|light mode|colou?rs?|font)\b/i;
const PLAIN_TEXT_REQUEST = /\b(copy card|copy-card|copyable|caption|tweet|email|message|bio|linkedin|post)\b/i;
const QUESTION_START = /^\s*(what|why|how|when|where|who|which|is|are|does|do|did|can you explain|could you explain|explain|tell me)\b/i;

/**
 * Conservative check for "change the thing you just built". It only decides whether to LOOK for an
 * artifact to revise; the caller still needs a ready artifact in the same conversation.
 */
export function isArtifactEditRequest(message: string): boolean {
  const text = message.trim();
  if (!text || text.length > 500) return false;
  if (PLAIN_TEXT_REQUEST.test(text)) return false;
  if (QUESTION_START.test(text) && !EDIT_VERB.test(text.split(/[?.!]/)[0] ?? "")) return false;
  return EDIT_VERB.test(text) && ARTIFACT_REFERENCE.test(text);
}

async function readText(db: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await db.storage.from(AGENT_ARTIFACT_BUCKET).download(path);
  if (error || !data) return null;
  const text = await data.text();
  return text.length > MAX_EDIT_FILE_CHARS ? null : text;
}

/** Loads the latest artifact in this conversation, or a specific user-owned artifact by explicit ID. */
export async function loadEditableArtifact(
  db: SupabaseClient,
  args: { userId: string; threadId?: string; artifactId?: string },
): Promise<EditableArtifact | null> {
  let query = db.from("agent_artifacts")
    .select("id,title,artifact_type,entry_file,format,source_content,version")
    .eq("user_id", args.userId).eq("status", "ready")
    .in("artifact_type", ["website", "file"]);
  // An explicitly attached artifact wins (it may come from another chat); otherwise the newest one here.
  query = args.artifactId ? query.eq("id", args.artifactId) : query.eq("thread_id", args.threadId ?? "");
  const { data: artifact, error } = await query.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error || !artifact) return null;
  const version = Number(artifact.version ?? 1) || 1;
  const title = String(artifact.title ?? "").trim();
  if (!title) return null;

  if (artifact.artifact_type === "file") {
    if (artifact.format !== "pdf" || typeof artifact.source_content !== "string" || !artifact.source_content.trim()) return null;
    return {
      artifactId: String(artifact.id), title, version, outputType: "pdf", entryFile: "document.md",
      files: [{ path: "document.md", contentType: "text/markdown", content: artifact.source_content.slice(0, MAX_EDIT_FILE_CHARS) }],
    };
  }

  const { data: rows, error: filesError } = await db.from("agent_artifact_files")
    .select("relative_path,content_type,byte_size,storage_path")
    .eq("artifact_id", artifact.id).eq("user_id", args.userId).limit(MAX_EDIT_FILES + 1);
  if (filesError || !rows?.length || rows.length > MAX_EDIT_FILES) return null;
  const files: EditableArtifactFile[] = [];
  let total = 0;
  for (const row of rows) {
    const content = await readText(db, String(row.storage_path));
    if (content === null) return null;
    total += content.length;
    if (total > MAX_EDIT_TOTAL_CHARS) return null;
    files.push({ path: String(row.relative_path), contentType: String(row.content_type), content });
  }
  const entryFile = String(artifact.entry_file || "index.html");
  if (!files.some((file) => file.path === entryFile)) return null;
  return { artifactId: String(artifact.id), title, version, outputType: "website", entryFile, files };
}

/**
 * Turns the planner's list of files to change into a full revision plan: every existing file stays in the
 * project (rewritten when listed, copied byte-for-byte otherwise) and new files are appended.
 */
export function mergeRevisionPlan(
  planned: AgentBuildPlan,
  base: EditableArtifact,
): { plan: AgentBuildPlan; copyPaths: string[] } {
  const plannedByPath = new Map(planned.files.map((file) => [file.path, file]));
  const files = base.files.map((file) => ({
    path: file.path,
    contentType: file.contentType,
    purpose: plannedByPath.get(file.path)?.purpose ?? "Unchanged file carried over from the previous version.",
  }));
  const copyPaths = base.files.filter((file) => !plannedByPath.has(file.path)).map((file) => file.path);
  if (base.outputType === "pdf" || copyPaths.length === base.files.length) {
    // A revision always changes something: when the planner named nothing usable, rewrite the entry file.
    const entry = base.files.find((file) => file.path === base.entryFile) ?? base.files[0]!;
    const index = copyPaths.indexOf(entry.path);
    if (index >= 0) copyPaths.splice(index, 1);
  }
  if (base.outputType !== "pdf") {
    for (const file of planned.files) {
      if (!files.some((existing) => existing.path === file.path)) files.push(file);
    }
  }
  const plan = validateAgentBuildPlan({
    outputType: base.outputType,
    title: base.title,
    description: planned.description,
    entryFile: base.entryFile,
    files,
  });
  return { plan, copyPaths };
}

/** The planner sees the existing project so it can name only the files that have to change. */
export function describeExistingProject(base: EditableArtifact): Record<string, unknown> {
  return {
    title: base.title,
    outputType: base.outputType,
    entryFile: base.entryFile,
    files: base.files.map((file) => ({ path: file.path, contentType: file.contentType, characters: file.content.length })),
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Ask AI to change this" and "send from library" attach a generated file by its ARTIFACT id. Those ids are not
 * uploads, so they must be split off before upload resolution (which would reject them as "not available").
 */
export async function splitArtifactReferences(
  db: SupabaseClient,
  args: { userId: string; ids: readonly string[] },
): Promise<{ artifactIds: string[]; otherIds: string[] }> {
  const candidates = [...new Set(args.ids.filter((id) => UUID_PATTERN.test(id)))];
  if (!candidates.length) return { artifactIds: [], otherIds: [...args.ids] };
  const { data, error } = await db.from("agent_artifacts").select("id")
    .eq("user_id", args.userId).eq("status", "ready").in("id", candidates);
  if (error || !data?.length) return { artifactIds: [], otherIds: [...args.ids] };
  const found = new Set(data.map((row) => String(row.id)));
  return { artifactIds: candidates.filter((id) => found.has(id)), otherIds: args.ids.filter((id) => !found.has(id)) };
}

/** With a file explicitly attached, anything that is not a pure question is a request to change it. */
export function isExplicitArtifactEditIntent(message: string): boolean {
  const text = message.trim();
  if (!text || PLAIN_TEXT_REQUEST.test(text)) return false;
  return !(QUESTION_START.test(text) && !EDIT_VERB.test(text.split(/[?.!]/)[0] ?? ""));
}

export type ArtifactIntent = "edit" | "new" | "chat";

export const ARTIFACT_INTENT_SCHEMA = {
  type: "object",
  properties: { intent: { type: "string", enum: ["edit", "new", "chat"] } },
  required: ["intent"],
  additionalProperties: false,
} as const;

export function buildArtifactIntentInstructions(artifact: { title: string; kind: string }): string {
  return [
    "You decide what the user's newest message wants, given that this chat already contains a file the assistant built.",
    `The existing file is a ${artifact.kind} titled "${artifact.title.slice(0, 80)}".`,
    "Answer with exactly one intent:",
    "edit = the user wants that existing file changed, extended, restyled, translated, shortened, fixed or regenerated (even if they only say 'make it darker', 'add a pricing section', 'no, it is still the old one' or 'try again').",
    "new = the user wants a different new file, site, document or PDF built from scratch.",
    "chat = anything else: questions, explanations, text to copy, calculations, greetings, advice.",
    "Never answer edit for a question about how something works, or for a request for plain text such as a post or email.",
  ].join("\n");
}

export function parseArtifactIntent(value: unknown): ArtifactIntent | null {
  if (typeof value !== "object" || value === null) return null;
  const intent = (value as { intent?: unknown }).intent;
  return intent === "edit" || intent === "new" || intent === "chat" ? intent : null;
}

/** Cheap pre-filter: is it worth asking the model at all? */
export function couldBeArtifactFollowUp(message: string): boolean {
  const text = message.trim();
  if (text.length < 4 || text.length > 400) return false;
  if (/^(hi|hey|hello|thanks|thank you|ok|okay|cool|nice|bye|yo|sup|whatsup|what'?s up)\b/i.test(text) && text.split(/\s+/).length <= 4) return false;
  return true;
}

/** Newest ready website/PDF in the chat, without loading its files. */
export async function findRecentArtifactSummary(
  db: SupabaseClient,
  args: { userId: string; threadId: string },
): Promise<{ id: string; title: string; kind: string } | null> {
  const { data } = await db.from("agent_artifacts").select("id,title,artifact_type,format,created_at")
    .eq("user_id", args.userId).eq("thread_id", args.threadId).eq("status", "ready")
    .in("artifact_type", ["website", "file"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const kind = data.artifact_type === "website" ? "website" : String(data.format ?? "file");
  return { id: String(data.id), title: String(data.title ?? ""), kind };
}
