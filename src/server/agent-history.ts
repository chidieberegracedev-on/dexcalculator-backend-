import { createSupabaseAdminClient } from "./supabase-admin.js";

type AdminDb = ReturnType<typeof createSupabaseAdminClient>;
type JsonRecord = Record<string, unknown>;

export interface AgentHistoryCursor {
  updatedAt: string;
  id: string;
}

export interface AgentHistoryThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  pinnedAt: string | null;
  projectId: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const THREAD_COLUMNS = "id,title,created_at,updated_at,archived_at,pinned_at,project_id";

function fail(code: string): never {
  throw new Error(code);
}

export function isHistoryUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function normalizeHistoryTitle(value: unknown): string {
  if (typeof value !== "string") fail("THREAD_TITLE_INVALID");
  const title = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!title || title.length > 60) fail("THREAD_TITLE_INVALID");
  return title;
}

export function normalizeProjectName(value: unknown): string {
  if (typeof value !== "string") fail("PROJECT_NAME_INVALID");
  const name = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!name || name.length > 40) fail("PROJECT_NAME_INVALID");
  return name;
}

export function normalizeHistoryThreadIds(value: unknown, singleId?: unknown): string[] {
  const raw = Array.isArray(value) ? value : singleId === undefined ? [] : [singleId];
  if (raw.length < 1 || raw.length > 100 || raw.some((id) => !isHistoryUuid(id))) {
    fail("THREAD_IDS_INVALID");
  }
  const ids = [...new Set(raw as string[])];
  if (ids.length > 100) fail("THREAD_IDS_INVALID");
  return ids;
}

function mapThread(row: JsonRecord): AgentHistoryThread {
  return {
    id: String(row.id),
    title: typeof row.title === "string" && row.title.trim() ? row.title : "Conversation",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    archivedAt: typeof row.archived_at === "string" ? row.archived_at : null,
    pinnedAt: typeof row.pinned_at === "string" ? row.pinned_at : null,
    projectId: typeof row.project_id === "string" ? row.project_id : null,
  };
}

function normalizeCursor(before: AgentHistoryCursor | null | undefined): AgentHistoryCursor | null {
  if (!before) return null;
  const parsed = new Date(before.updatedAt);
  if (!Number.isFinite(parsed.getTime()) || !isHistoryUuid(before.id)) fail("THREAD_LIST_CURSOR_INVALID");
  return { updatedAt: parsed.toISOString(), id: before.id };
}

async function getThreadPageQuery(
  db: AdminDb,
  userId: string,
  options: {
    limit: number;
    before: AgentHistoryCursor | null;
    archived: boolean;
    projectId?: string;
    pinned: boolean | null;
  },
): Promise<{ rows: JsonRecord[]; hasMore: boolean; nextCursor: AgentHistoryCursor | null }> {
  let query: any = db.from("agent_threads")
    .select(THREAD_COLUMNS)
    .eq("user_id", userId)
    .eq("incognito", false);

  query = options.archived
    ? query.not("archived_at", "is", null)
    : query.is("archived_at", null);

  if (options.projectId) query = query.eq("project_id", options.projectId);
  if (options.pinned === true) query = query.not("pinned_at", "is", null);
  if (options.pinned === false) query = query.is("pinned_at", null);

  if (options.before) {
    query = query.or(
      "updated_at.lt." + options.before.updatedAt
        + ",and(updated_at.eq." + options.before.updatedAt + ",id.lt." + options.before.id + ")",
    );
  }

  if (options.pinned === true) {
    query = query.order("pinned_at", { ascending: false })
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false });
  } else {
    query = query.order("updated_at", { ascending: false })
      .order("id", { ascending: false });
  }
  const { data, error } = await query.limit(options.limit + 1);

  if (error) throw new Error("THREAD_LIST_READ_FAILED");
  const fetched = (data ?? []) as JsonRecord[];
  const hasMore = fetched.length > options.limit;
  const rows = fetched.slice(0, options.limit);
  const last = rows.at(-1);

  return {
    rows,
    hasMore,
    nextCursor: hasMore && last ? {
      updatedAt: new Date(String(last.updated_at)).toISOString(),
      id: String(last.id),
    } : null,
  };
}

export async function getAgentHistoryThreadsPage(
  db: AdminDb,
  userId: string,
  options: {
    bucket?: "active" | "archived" | "project";
    projectId?: string;
    limit?: number;
    before?: AgentHistoryCursor | null;
  } = {},
): Promise<{
  threads: AgentHistoryThread[];
  pinnedThreads: AgentHistoryThread[];
  archivedCount: number;
  hasMore: boolean;
  nextCursor: AgentHistoryCursor | null;
}> {
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 50)));
  const before = normalizeCursor(options.before);
  const bucket = options.bucket ?? "active";
  const projectId = options.projectId;

  if (bucket === "project") {
    if (!isHistoryUuid(projectId)) fail("PROJECT_ID_INVALID");
    const { data: project, error: projectError } = await db.from("agent_projects")
      .select("id").eq("id", projectId).eq("user_id", userId).maybeSingle();
    if (projectError) throw new Error("PROJECT_LOOKUP_FAILED");
    if (!project) fail("PROJECT_NOT_FOUND");
  }

  if (bucket === "active" && !projectId) {
    const [pinned, regular, archivedCountResult] = await Promise.all([
      getThreadPageQuery(db, userId, {
        limit: 5,
        before: null,
        archived: false,
        pinned: true,
      }),
      getThreadPageQuery(db, userId, {
        limit,
        before,
        archived: false,
        pinned: false,
      }),
      db.from("agent_threads")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("incognito", false)
        .not("archived_at", "is", null),
    ]);
    if (archivedCountResult.error) throw new Error("ARCHIVED_THREAD_COUNT_FAILED");
    const pinnedThreads = pinned.rows.map(mapThread);
    const regularThreads = regular.rows.map(mapThread);
    return {
      // Include pins in the first page for older clients that only read threads.
      // The dedicated pinnedThreads field lets the redesigned UI render its own section.
      threads: before ? regularThreads : [...pinnedThreads, ...regularThreads],
      pinnedThreads,
      archivedCount: archivedCountResult.count ?? 0,
      hasMore: regular.hasMore,
      nextCursor: regular.nextCursor,
    };
  }

  const result = await getThreadPageQuery(db, userId, {
    limit,
    before,
    archived: bucket === "archived",
    projectId,
    pinned: null,
  });

  return {
    threads: result.rows.map(mapThread),
    pinnedThreads: [],
    archivedCount: 0,
    hasMore: result.hasMore,
    nextCursor: result.nextCursor,
  };
}

export async function searchAgentHistory(
  db: AdminDb,
  userId: string,
  query: unknown,
  requestedLimit?: unknown,
): Promise<{ threads: AgentHistoryThread[]; query: string }> {
  if (typeof query !== "string") fail("THREAD_SEARCH_QUERY_INVALID");
  const normalized = query.trim().replace(/\s+/g, " ");
  if (normalized.length < 2 || normalized.length > 120) fail("THREAD_SEARCH_QUERY_INVALID");
  const limit = requestedLimit === undefined ? 50 : Number(requestedLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail("THREAD_SEARCH_LIMIT_INVALID");

  const { data, error } = await db.rpc("search_agent_threads", {
    p_user_id: userId,
    p_query: normalized,
    p_limit: limit,
  });

  if (error) throw new Error("THREAD_SEARCH_FAILED");
  return {
    query: normalized,
    threads: ((data ?? []) as JsonRecord[]).map(mapThread),
  };
}

export async function getAgentHistoryProjects(
  db: AdminDb,
  userId: string,
): Promise<{ projects: Array<{ id: string; name: string; createdAt: string; updatedAt: string; threadCount: number }> }> {
  const { data, error } = await db.rpc("list_agent_projects", { p_user_id: userId });
  if (error) throw new Error("PROJECT_LIST_FAILED");
  return {
    projects: ((data ?? []) as JsonRecord[]).map((project) => ({
      id: String(project.id),
      name: String(project.name),
      createdAt: String(project.created_at),
      updatedAt: String(project.updated_at),
      threadCount: Number(project.thread_count ?? 0),
    })),
  };
}

function getRpcErrorCode(error: unknown, fallback: string): string {
  const message = error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message ?? "")
    : "";
  const known = [
    "PIN_LIMIT_REACHED",
    "THREAD_NOT_FOUND",
    "PROJECT_NOT_FOUND",
    "THREADS_TOO_MANY",
    "THREAD_IDS_INVALID",
    "PROJECT_NAME_TAKEN",
  ];
  return known.find((code) => message.includes(code)) ?? fallback;
}

export async function mutateAgentHistory(
  db: AdminDb,
  userId: string,
  body: JsonRecord,
): Promise<JsonRecord> {
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "rename_thread") {
    if (!isHistoryUuid(body.threadId)) fail("THREAD_ID_INVALID");
    const title = normalizeHistoryTitle(body.title);
    const { data, error } = await db.from("agent_threads")
      .update({ title, updated_at: new Date().toISOString() })
      .eq("id", body.threadId)
      .eq("user_id", userId)
      .eq("incognito", false)
      .select(THREAD_COLUMNS)
      .maybeSingle();
    if (error) throw new Error("THREAD_RENAME_FAILED");
    if (!data) fail("THREAD_NOT_FOUND");
    return { action, thread: mapThread(data as JsonRecord) };
  }

  if (action === "pin_thread" || action === "unpin_thread") {
    if (!isHistoryUuid(body.threadId)) fail("THREAD_ID_INVALID");
    const { data, error } = await db.rpc("set_agent_thread_pin", {
      p_user_id: userId,
      p_thread_id: body.threadId,
      p_pinned: action === "pin_thread",
      // A paid limit is deliberately not accepted from the client. Until a
      // verified billing entitlement exists, all accounts receive the Free cap.
      p_pin_limit: 5,
    });
    if (error) throw new Error(getRpcErrorCode(error, "THREAD_PIN_UPDATE_FAILED"));
    return { action, result: data };
  }

  const actionMap: Record<string, string> = {
    archive_thread: "archive",
    archive_threads: "archive",
    bulk_archive: "archive",
    unarchive_thread: "unarchive",
    unarchive_threads: "unarchive",
    move_thread: "move",
    move_threads: "move",
    bulk_move: "move",
    delete_thread: "delete",
    delete_threads: "delete",
    bulk_delete: "delete",
  };
  const managedAction = actionMap[action];

  if (managedAction) {
    let ids: string[];
    if (Array.isArray(body.threadIds)) ids = normalizeHistoryThreadIds(body.threadIds);
    else ids = normalizeHistoryThreadIds(undefined, body.threadId);

    let projectId: string | null = null;
    if (managedAction === "move") {
      // Null explicitly means remove from project; omission is not an implicit move.
      if (body.projectId === undefined) fail("PROJECT_ID_INVALID");
      if (body.projectId !== null && !isHistoryUuid(body.projectId)) {
        fail("PROJECT_ID_INVALID");
      }
      projectId = isHistoryUuid(body.projectId) ? body.projectId : null;
    }

    const { data, error } = await db.rpc("manage_agent_threads", {
      p_user_id: userId,
      p_action: managedAction,
      p_thread_ids: ids,
      p_project_id: projectId,
    });
    if (error) throw new Error(getRpcErrorCode(error, "THREAD_BULK_ACTION_FAILED"));
    return {
      action,
      ...(managedAction === "delete" ? { deletedIds: (data as JsonRecord)?.deletedIds ?? ids } : { result: data }),
    };
  }

  if (action === "create_project") {
    const name = normalizeProjectName(body.name);
    const threadIds = body.threadIds === undefined
      ? []
      : normalizeHistoryThreadIds(body.threadIds);
    const { data, error } = await db.rpc("create_agent_project", {
      p_user_id: userId,
      p_name: name,
      p_thread_ids: threadIds,
    });
    if (error) {
      const code = getRpcErrorCode(error, "PROJECT_CREATE_FAILED");
      if (code === "PROJECT_NAME_TAKEN" || String((error as { code?: unknown }).code ?? "") === "23505") {
        fail("PROJECT_NAME_TAKEN");
      }
      throw new Error(code);
    }
    const result = data as JsonRecord;
    const project = result.project && typeof result.project === "object" && !Array.isArray(result.project)
      ? result.project as JsonRecord : {};
    return {
      action,
      project: {
        id: String(project.id),
        name: String(project.name),
        createdAt: String(project.createdAt),
        updatedAt: String(project.updatedAt),
        threadCount: Number(project.threadCount ?? 0),
      },
      movedThreadIds: Array.isArray(result.movedThreadIds) ? result.movedThreadIds : [],
    };
  }

  fail("HISTORY_ACTION_INVALID");
}
