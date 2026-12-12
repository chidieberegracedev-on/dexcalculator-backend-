/**
 * YouTube research through the official YouTube Data API v3 (public data only).
 *
 * Environment (Vercel):
 *   YOUTUBE_DATA_API_KEY   required to enable the tool - an API key with "YouTube Data API v3" enabled
 *
 * Quota (default 10,000 units/day per Google project). This module is written to stay cheap:
 *   channels.list, playlistItems.list, videos.list, commentThreads.list   = 1 unit per call
 *   search.list                                                           = 100 units per call
 * Handles, channel IDs and URLs are resolved with channels.list (1 unit). search.list is only used when the
 * caller gives a plain name, or asks for a topic search.
 *
 * What the API cannot provide (the tool says so instead of guessing): private creator analytics (watch time,
 * impressions, CTR, revenue, audience retention) and transcripts of other people's videos (captions.download needs
 * the channel owner's OAuth consent). Never present such figures.
 */

export type AgentYoutubeAction = "channel_overview" | "channel_videos" | "video_details" | "search";
export interface AgentYoutubeToolCall { callId: string; name: "agent_youtube"; arguments: Record<string, unknown> }
export interface AgentYoutubeConfig { apiKey: string }

type JsonRecord = Record<string, unknown>;
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const API = "https://www.googleapis.com/youtube/v3";
const isRecord = (v: unknown): v is JsonRecord => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => typeof v === "string" ? v.trim() : "";
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};

export function readYoutubeConfig(env: Record<string, string | undefined>): AgentYoutubeConfig | null {
  const apiKey = env.YOUTUBE_DATA_API_KEY?.trim();
  return apiKey ? { apiKey } : null;
}

export function getAgentYoutubeToolDeclarations(config: AgentYoutubeConfig | null): JsonRecord[] {
  if (!config) return [];
  return [{
    type: "function",
    name: "agent_youtube",
    description: [
      "Official YouTube Data API: public channel and video facts. Actions:",
      "channel_overview = identity, description, public subscriber/view/video counts, country, join date, keywords, banner and avatar;",
      "channel_videos = a channel's uploads with views, likes, comments, duration, publish date, thumbnail, views per day (sort recent or most_viewed; most_viewed scans up to 200 recent uploads);",
      "video_details = full facts for one video or several (title, description, tags, stats, duration, thumbnails, top comments);",
      "search = find channels or videos by topic.",
      "target = a channel @handle, channel URL, channel ID (UC...), video URL/ID, or a plain name/query.",
      "It cannot return private creator analytics (watch time, CTR, impressions, revenue) or transcripts of other people's videos. Say so when asked; never estimate them.",
    ].join(" "),
    strict: true,
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["channel_overview", "channel_videos", "video_details", "search"] },
        target: { type: "string", minLength: 1, maxLength: 300 },
        limit: { type: "integer", minimum: 1, maximum: 50 },
        sort: { type: "string", enum: ["recent", "most_viewed"] },
        searchType: { type: "string", enum: ["channel", "video"] },
      },
      required: ["action", "target", "limit", "sort", "searchType"],
      additionalProperties: false,
    },
  }];
}

export function parseAgentYoutubeToolCalls(output: unknown): AgentYoutubeToolCall[] {
  const calls: AgentYoutubeToolCall[] = [];
  for (const item of list(output)) {
    if (!isRecord(item) || item.type !== "function_call" || item.name !== "agent_youtube" || typeof item.call_id !== "string") continue;
    let args: unknown = {};
    try { args = typeof item.arguments === "string" ? JSON.parse(item.arguments) : item.arguments; } catch { args = {}; }
    calls.push({ callId: item.call_id, name: "agent_youtube", arguments: isRecord(args) ? args : {} });
  }
  return calls;
}

// ---------- target parsing ----------

export type YoutubeTarget =
  | { kind: "handle"; handle: string }
  | { kind: "channelId"; id: string }
  | { kind: "videoId"; id: string }
  | { kind: "name"; query: string };

const CHANNEL_ID = /^UC[\w-]{22}$/;
const VIDEO_ID = /^[\w-]{11}$/;

export function parseYoutubeTarget(raw: string): YoutubeTarget {
  const value = raw.trim();
  if (CHANNEL_ID.test(value)) return { kind: "channelId", id: value };
  if (value.startsWith("@") && /^@[\w.\-]{3,100}$/.test(value)) return { kind: "handle", handle: value.slice(1) };
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.replace(/^www\.|^m\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
      if (VIDEO_ID.test(id)) return { kind: "videoId", id };
    }
    if (host === "youtube.com" || host === "music.youtube.com") {
      const v = url.searchParams.get("v");
      if (v && VIDEO_ID.test(v)) return { kind: "videoId", id: v };
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] && parts[0].startsWith("@")) return { kind: "handle", handle: parts[0].slice(1) };
      if (parts[0] === "channel" && CHANNEL_ID.test(parts[1] ?? "")) return { kind: "channelId", id: parts[1] };
      if ((parts[0] === "shorts" || parts[0] === "live" || parts[0] === "embed") && VIDEO_ID.test(parts[1] ?? "")) return { kind: "videoId", id: parts[1] };
      if ((parts[0] === "c" || parts[0] === "user") && parts[1]) return { kind: "name", query: parts[1] };
    }
  } catch { /* plain text */ }
  // A bare 11-character token containing a digit, "_" or "-" is treated as a video ID; ordinary words are names.
  if (VIDEO_ID.test(value) && /[0-9_-]/.test(value)) return { kind: "videoId", id: value };
  return { kind: "name", query: value.slice(0, 120) };
}

// ---------- helpers ----------

export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  return (Number(m[1] ?? 0) * 86400) + (Number(m[2] ?? 0) * 3600) + (Number(m[3] ?? 0) * 60) + Number(m[4] ?? 0);
}

function bestThumb(thumbs: unknown): string | null {
  if (!isRecord(thumbs)) return null;
  for (const key of ["maxres", "standard", "high", "medium", "default"]) {
    const t = thumbs[key];
    if (isRecord(t) && str(t.url).startsWith("https://")) return str(t.url);
  }
  return null;
}

export const videoUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const channelUrl = (id: string, handle?: string | null) =>
  handle ? `https://www.youtube.com/${handle.startsWith("@") ? handle : `@${handle}`}` : `https://www.youtube.com/channel/${id}`;

export class YoutubeApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

async function ytGet(config: AgentYoutubeConfig, endpoint: string, params: Record<string, string>, fetcher: Fetcher): Promise<JsonRecord> {
  const qs = new URLSearchParams({ ...params, key: config.apiKey });
  const response = await fetcher(`${API}/${endpoint}?${qs.toString()}`, { signal: AbortSignal.timeout(12_000) });
  let body: unknown = null;
  try { body = await response.json(); } catch { /* non-JSON error */ }
  if (!response.ok) {
    const err = isRecord(body) && isRecord(body.error) ? body.error : {};
    const reason = str(list(err.errors).map((e) => isRecord(e) ? str(e.reason) : "").find(Boolean));
    if (response.status === 403 && /quota|rateLimit/i.test(reason)) throw new YoutubeApiError("YOUTUBE_QUOTA_EXCEEDED", "The YouTube API daily quota is used up. Say research on YouTube is temporarily limited.");
    if (response.status === 400 && /keyInvalid/i.test(reason)) throw new YoutubeApiError("YOUTUBE_KEY_INVALID", "The YouTube API key is not valid.");
    if (response.status === 403 && /accessNotConfigured|forbidden|ipRefererBlocked/i.test(reason)) throw new YoutubeApiError("YOUTUBE_ACCESS_DENIED", "The YouTube Data API v3 is not enabled for this key.");
    if (response.status === 403 && /commentsDisabled/i.test(reason)) throw new YoutubeApiError("YOUTUBE_COMMENTS_DISABLED", "Comments are disabled for this video.");
    throw new YoutubeApiError("YOUTUBE_HTTP_ERROR", `YouTube returned HTTP ${response.status}.`);
  }
  return isRecord(body) ? body : {};
}

// ---------- shaping ----------

export function shapeChannel(item: JsonRecord): JsonRecord {
  const snippet = isRecord(item.snippet) ? item.snippet : {};
  const stats = isRecord(item.statistics) ? item.statistics : {};
  const content = isRecord(item.contentDetails) ? item.contentDetails : {};
  const related = isRecord(content.relatedPlaylists) ? content.relatedPlaylists : {};
  const branding = isRecord(item.brandingSettings) ? item.brandingSettings : {};
  const brandChannel = isRecord(branding.channel) ? branding.channel : {};
  const brandImage = isRecord(branding.image) ? branding.image : {};
  const topics = isRecord(item.topicDetails) ? list(item.topicDetails.topicCategories).map(str).filter(Boolean) : [];
  const id = str(item.id);
  const customUrl = str(snippet.customUrl) || null;
  const hidden = stats.hiddenSubscriberCount === true;
  return {
    id,
    title: str(snippet.title),
    handle: customUrl,
    url: channelUrl(id, customUrl),
    description: str(snippet.description).slice(0, 1200),
    country: str(snippet.country) || null,
    publishedAt: str(snippet.publishedAt) || null,
    avatarUrl: bestThumb(snippet.thumbnails),
    bannerUrl: str(brandImage.bannerExternalUrl) || null,
    keywords: str(brandChannel.keywords).slice(0, 400) || null,
    topicCategories: topics.map((t) => t.split("/").pop() ?? t).slice(0, 8),
    subscriberCount: hidden ? null : num(stats.subscriberCount),
    subscribersHidden: hidden,
    viewCount: num(stats.viewCount),
    videoCount: num(stats.videoCount),
    uploadsPlaylistId: str(related.uploads) || null,
  };
}

export function shapeVideo(item: JsonRecord, now: Date, includeFull = false): JsonRecord {
  const snippet = isRecord(item.snippet) ? item.snippet : {};
  const stats = isRecord(item.statistics) ? item.statistics : {};
  const content = isRecord(item.contentDetails) ? item.contentDetails : {};
  const id = str(item.id);
  const published = str(snippet.publishedAt);
  const views = num(stats.viewCount);
  const likes = num(stats.likeCount);
  const comments = num(stats.commentCount);
  const durationSeconds = parseIsoDuration(str(content.duration));
  const publishedMs = Date.parse(published);
  const ageDays = Number.isFinite(publishedMs) ? Math.max(1, Math.round((now.getTime() - publishedMs) / 86_400_000)) : null;
  const out: JsonRecord = {
    id,
    title: str(snippet.title).slice(0, 200),
    url: videoUrl(id),
    channelId: str(snippet.channelId),
    channelTitle: str(snippet.channelTitle),
    publishedAt: published || null,
    ageDays,
    durationSeconds,
    likelyShort: durationSeconds > 0 && durationSeconds <= 180,
    viewCount: views,
    likeCount: likes,
    commentCount: comments,
    viewsPerDay: views !== null && ageDays ? Math.round(views / ageDays) : null,
    likeRatePercent: views && likes !== null ? Number(((likes / views) * 100).toFixed(2)) : null,
    commentRatePercent: views && comments !== null ? Number(((comments / views) * 100).toFixed(3)) : null,
    thumbnailUrl: bestThumb(snippet.thumbnails),
  };
  if (includeFull) {
    out.description = str(snippet.description).slice(0, 1500);
    out.tags = list(snippet.tags).map(str).filter(Boolean).slice(0, 25);
    out.categoryId = str(snippet.categoryId) || null;
    out.defaultLanguage = str(snippet.defaultLanguage ?? snippet.defaultAudioLanguage) || null;
  }
  return out;
}

export interface YoutubeSummaryStats {
  count: number; medianViews: number | null; meanViews: number | null; topVideoId: string | null;
  shortsShare: number | null; medianDurationSeconds: number | null; uploadsPerMonth: number | null;
}

export function summarizeVideos(videos: JsonRecord[]): YoutubeSummaryStats {
  const views = videos.map((v) => num(v.viewCount)).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const durations = videos.map((v) => num(v.durationSeconds)).filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
  const median = (xs: number[]) => xs.length ? (xs.length % 2 ? xs[(xs.length - 1) / 2] : Math.round((xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2)) : null;
  const dates = videos.map((v) => Date.parse(str(v.publishedAt))).filter(Number.isFinite).sort((a, b) => a - b);
  let uploadsPerMonth: number | null = null;
  if (dates.length >= 3) {
    const spanDays = Math.max(1, (dates[dates.length - 1] - dates[0]) / 86_400_000);
    uploadsPerMonth = Number(((dates.length - 1) / spanDays * 30.4).toFixed(1));
  }
  const top = [...videos].sort((a, b) => (num(b.viewCount) ?? 0) - (num(a.viewCount) ?? 0))[0];
  return {
    count: videos.length,
    medianViews: median(views),
    meanViews: views.length ? Math.round(views.reduce((a, b) => a + b, 0) / views.length) : null,
    topVideoId: top ? str(top.id) || null : null,
    shortsShare: videos.length ? Number((videos.filter((v) => v.likelyShort === true).length / videos.length).toFixed(2)) : null,
    medianDurationSeconds: median(durations),
    uploadsPerMonth,
  };
}

// ---------- API operations ----------

const CHANNEL_PARTS = "snippet,statistics,contentDetails,brandingSettings,topicDetails";

async function resolveChannel(config: AgentYoutubeConfig, target: YoutubeTarget, fetcher: Fetcher): Promise<JsonRecord> {
  if (target.kind === "videoId") {
    const video = await ytGet(config, "videos", { part: "snippet", id: target.id }, fetcher);
    const channelId = str(isRecord(list(video.items)[0]) ? (isRecord((list(video.items)[0] as JsonRecord).snippet) ? ((list(video.items)[0] as JsonRecord).snippet as JsonRecord).channelId : "") : "");
    if (!channelId) throw new YoutubeApiError("YOUTUBE_NOT_FOUND", "No public video was found for that link.");
    return resolveChannel(config, { kind: "channelId", id: channelId }, fetcher);
  }
  let params: Record<string, string>;
  if (target.kind === "channelId") params = { part: CHANNEL_PARTS, id: target.id };
  else if (target.kind === "handle") params = { part: CHANNEL_PARTS, forHandle: `@${target.handle}` };
  else {
    const found = await ytGet(config, "search", { part: "snippet", type: "channel", q: target.query, maxResults: "1" }, fetcher);
    const first = list(found.items)[0];
    const channelId = isRecord(first) && isRecord(first.id) ? str(first.id.channelId) : "";
    if (!channelId) throw new YoutubeApiError("YOUTUBE_NOT_FOUND", "No public channel matched that name.");
    params = { part: CHANNEL_PARTS, id: channelId };
  }
  const data = await ytGet(config, "channels", params, fetcher);
  const item = list(data.items)[0];
  if (!isRecord(item)) throw new YoutubeApiError("YOUTUBE_NOT_FOUND", "No public channel matched that target.");
  return item;
}

async function fetchVideoDetails(config: AgentYoutubeConfig, ids: string[], fetcher: Fetcher): Promise<JsonRecord[]> {
  const out: JsonRecord[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const data = await ytGet(config, "videos", { part: "snippet,statistics,contentDetails", id: batch.join(","), maxResults: "50" }, fetcher);
    for (const item of list(data.items)) if (isRecord(item)) out.push(item);
  }
  return out;
}

async function fetchUploadIds(config: AgentYoutubeConfig, uploadsPlaylistId: string, max: number, fetcher: Fetcher): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  while (ids.length < max) {
    const params: Record<string, string> = { part: "contentDetails", playlistId: uploadsPlaylistId, maxResults: String(Math.min(50, max - ids.length)) };
    if (pageToken) params.pageToken = pageToken;
    const data = await ytGet(config, "playlistItems", params, fetcher);
    for (const item of list(data.items)) {
      const details = isRecord(item) && isRecord(item.contentDetails) ? item.contentDetails : {};
      const id = str(details.videoId);
      if (id) ids.push(id);
    }
    pageToken = str(data.nextPageToken);
    if (!pageToken) break;
  }
  return ids;
}

export interface YoutubeSourceRef { title: string; url: string; domain: string }

/** Public, user-openable YouTube links the answer may cite; used by source enforcement. */
export function collectYoutubeSources(result: JsonRecord): YoutubeSourceRef[] {
  const out: YoutubeSourceRef[] = [];
  const channel = isRecord(result.channel) ? result.channel : null;
  if (channel && str(channel.url)) out.push({ title: `${str(channel.title)} - YouTube channel`, url: str(channel.url), domain: "youtube.com" });
  for (const v of [...list(result.videos), ...list(result.results)]) {
    if (isRecord(v) && str(v.url)) out.push({ title: str(v.title) || "YouTube", url: str(v.url), domain: "youtube.com" });
  }
  return out;
}

export async function executeAgentYoutubeToolCall(
  call: AgentYoutubeToolCall,
  config: AgentYoutubeConfig | null,
  fetcher: Fetcher = fetch,
  now: () => Date = () => new Date(),
): Promise<JsonRecord> {
  if (!config) return { ok: false, code: "YOUTUBE_NOT_CONFIGURED", message: "YouTube research is not available right now." };
  const action = str(call.arguments.action) as AgentYoutubeAction;
  const rawTarget = str(call.arguments.target);
  if (!rawTarget) return { ok: false, code: "YOUTUBE_TARGET_MISSING", message: "A channel, video or search text is required." };
  const limit = Math.min(50, Math.max(1, Math.round(Number(call.arguments.limit) || 10)));
  const retrievedAt = now().toISOString();
  const notes = [
    "Only public YouTube data. Private analytics (watch time, impressions, CTR, revenue, retention) and other creators' transcripts are not available; do not estimate them.",
  ];
  try {
    const target = parseYoutubeTarget(rawTarget);
    if (action === "channel_overview") {
      const channel = shapeChannel(await resolveChannel(config, target, fetcher));
      return { ok: true, action, retrievedAt, channel, notes, untrusted: true };
    }
    if (action === "channel_videos") {
      const channelRaw = await resolveChannel(config, target, fetcher);
      const channel = shapeChannel(channelRaw);
      const uploads = str(channel.uploadsPlaylistId);
      if (!uploads) throw new YoutubeApiError("YOUTUBE_NO_UPLOADS", "This channel has no public uploads list.");
      const mostViewed = str(call.arguments.sort) === "most_viewed";
      const scan = mostViewed ? 200 : limit;
      const ids = await fetchUploadIds(config, uploads, scan, fetcher);
      const details = await fetchVideoDetails(config, ids, fetcher);
      const shaped = details.map((d) => shapeVideo(d, now()));
      const ordered = mostViewed
        ? [...shaped].sort((a, b) => (num(b.viewCount) ?? 0) - (num(a.viewCount) ?? 0))
        : [...shaped].sort((a, b) => Date.parse(str(b.publishedAt)) - Date.parse(str(a.publishedAt)));
      return {
        ok: true, action, retrievedAt, channel, sort: mostViewed ? "most_viewed" : "recent",
        scannedUploads: shaped.length, videos: ordered.slice(0, limit),
        summary: summarizeVideos(shaped),
        notes: [...notes, mostViewed ? `most_viewed ranks the ${shaped.length} most recent uploads scanned, not the channel's entire history.` : "recent lists newest uploads first."],
        untrusted: true,
      };
    }
    if (action === "video_details") {
      const ids = rawTarget.split(/[\s,]+/).map((t) => parseYoutubeTarget(t)).filter((t): t is { kind: "videoId"; id: string } => t.kind === "videoId").map((t) => t.id).slice(0, 10);
      if (ids.length === 0) throw new YoutubeApiError("YOUTUBE_NOT_FOUND", "Give a video URL or ID.");
      const details = await fetchVideoDetails(config, ids, fetcher);
      const videos = details.map((d) => shapeVideo(d, now(), true));
      if (videos.length === 0) throw new YoutubeApiError("YOUTUBE_NOT_FOUND", "No public video matched.");
      // Top comments for the first video only: 1 quota unit, and comments are untrusted text.
      let topComments: JsonRecord[] = [];
      try {
        const c = await ytGet(config, "commentThreads", { part: "snippet", videoId: ids[0], order: "relevance", maxResults: "5", textFormat: "plainText" }, fetcher);
        topComments = list(c.items).map((t) => {
          const top = isRecord(t) && isRecord(t.snippet) && isRecord(t.snippet.topLevelComment) && isRecord(t.snippet.topLevelComment.snippet) ? t.snippet.topLevelComment.snippet : {};
          return { text: str(top.textDisplay).slice(0, 280), likeCount: num(top.likeCount) };
        }).filter((c) => str(c.text));
      } catch { /* comments are optional */ }
      return { ok: true, action, retrievedAt, videos, topComments, notes, untrusted: true };
    }
    if (action === "search") {
      const type = str(call.arguments.searchType) === "channel" ? "channel" : "video";
      const found = await ytGet(config, "search", { part: "snippet", type, q: rawTarget.slice(0, 200), maxResults: String(Math.min(limit, 15)), order: "relevance" }, fetcher);
      const rows = list(found.items).filter(isRecord);
      if (type === "channel") {
        const results = rows.map((r) => {
          const id = isRecord(r.id) ? str(r.id.channelId) : "";
          const s = isRecord(r.snippet) ? r.snippet : {};
          return { id, title: str(s.title), url: channelUrl(id), description: str(s.description).slice(0, 200), thumbnailUrl: bestThumb(s.thumbnails) };
        }).filter((r) => r.id);
        return { ok: true, action, retrievedAt, results, notes, untrusted: true };
      }
      const ids = rows.map((r) => isRecord(r.id) ? str(r.id.videoId) : "").filter(Boolean);
      const details = ids.length ? await fetchVideoDetails(config, ids, fetcher) : [];
      return { ok: true, action, retrievedAt, results: details.map((d) => shapeVideo(d, now())), notes, untrusted: true };
    }
    return { ok: false, code: "YOUTUBE_ACTION_INVALID", message: "Unknown YouTube action." };
  } catch (error) {
    if (error instanceof YoutubeApiError) return { ok: false, code: error.code, message: error.message };
    return { ok: false, code: "YOUTUBE_TOOL_FAILED", message: "The YouTube request could not be completed. Say the YouTube check failed and use web search instead." };
  }
}
