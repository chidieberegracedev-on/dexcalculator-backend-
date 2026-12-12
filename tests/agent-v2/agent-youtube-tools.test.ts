import test from "node:test";
import assert from "node:assert/strict";
import {
  executeAgentYoutubeToolCall, getAgentYoutubeToolDeclarations, parseAgentYoutubeToolCalls, parseIsoDuration,
  parseYoutubeTarget, readYoutubeConfig, shapeVideo, summarizeVideos, collectYoutubeSources,
} from "../../src/server/agent-youtube-tools.js";

const config = { apiKey: "KEY" };
const now = () => new Date("2026-12-11T00:00:00Z");

function mockFetch(routes: Record<string, (url: URL) => unknown | { status: number; body: unknown }>) {
  const calls: URL[] = [];
  const fetcher = async (input: string) => {
    const url = new URL(input);
    calls.push(url);
    const name = url.pathname.split("/").pop()!;
    const handler = routes[name];
    if (!handler) return new Response(JSON.stringify({ error: { errors: [{ reason: "notFound" }] } }), { status: 404 });
    const out = handler(url) as any;
    if (out && typeof out === "object" && "status" in out && "body" in out) return new Response(JSON.stringify(out.body), { status: out.status });
    return new Response(JSON.stringify(out), { status: 200 });
  };
  return { fetcher, calls };
}

const channelItem = {
  id: "UCX6OQ3DkcsbYNE6H8uQQuVA",
  snippet: { title: "MrBeast", customUrl: "@MrBeast", description: "SUBSCRIBE", country: "US", publishedAt: "2012-02-20T00:00:00Z", thumbnails: { high: { url: "https://yt3.example/avatar.jpg" } } },
  statistics: { subscriberCount: "400000000", viewCount: "90000000000", videoCount: "850", hiddenSubscriberCount: false },
  contentDetails: { relatedPlaylists: { uploads: "UUX6OQ3DkcsbYNE6H8uQQuVA" } },
  brandingSettings: { channel: { keywords: "challenge giveaway" }, image: { bannerExternalUrl: "https://yt3.example/banner.jpg" } },
};
const videoItem = (id: string, views: number, published: string, duration = "PT12M30S") => ({
  id,
  snippet: { title: `Video ${id}`, channelId: channelItem.id, channelTitle: "MrBeast", publishedAt: published, thumbnails: { maxres: { url: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` } } },
  statistics: { viewCount: String(views), likeCount: String(Math.round(views * 0.04)), commentCount: String(Math.round(views * 0.002)) },
  contentDetails: { duration },
});

test("the tool is only declared when YOUTUBE_DATA_API_KEY is set", () => {
  assert.equal(readYoutubeConfig({}), null);
  assert.deepEqual(getAgentYoutubeToolDeclarations(null), []);
  const key = readYoutubeConfig({ YOUTUBE_DATA_API_KEY: " abc " });
  assert.deepEqual(key, { apiKey: "abc" });
  const [decl] = getAgentYoutubeToolDeclarations(key) as any[];
  assert.equal(decl.name, "agent_youtube");
  assert.equal(decl.strict, true);
  assert.deepEqual(decl.parameters.required.sort(), Object.keys(decl.parameters.properties).sort());
});

test("targets are parsed from handles, URLs, IDs and plain names", () => {
  assert.deepEqual(parseYoutubeTarget("@MrBeast"), { kind: "handle", handle: "MrBeast" });
  assert.deepEqual(parseYoutubeTarget("https://www.youtube.com/@MrBeast/videos"), { kind: "handle", handle: "MrBeast" });
  assert.deepEqual(parseYoutubeTarget("https://www.youtube.com/channel/UCX6OQ3DkcsbYNE6H8uQQuVA"), { kind: "channelId", id: "UCX6OQ3DkcsbYNE6H8uQQuVA" });
  assert.deepEqual(parseYoutubeTarget("https://youtu.be/dQw4w9WgXcQ"), { kind: "videoId", id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseYoutubeTarget("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5"), { kind: "videoId", id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseYoutubeTarget("https://www.youtube.com/shorts/abcDEF12345"), { kind: "videoId", id: "abcDEF12345" });
  assert.deepEqual(parseYoutubeTarget("MrBeast"), { kind: "name", query: "MrBeast" });
  assert.deepEqual(parseYoutubeTarget("Dude Perfect"), { kind: "name", query: "Dude Perfect" });
});

test("ISO durations and video shaping derive useful public metrics", () => {
  assert.equal(parseIsoDuration("PT1H2M3S"), 3723);
  assert.equal(parseIsoDuration("PT45S"), 45);
  const v = shapeVideo(videoItem("aaaaaaaaaaa", 1_000_000, "2026-12-01T00:00:00Z", "PT45S"), now());
  assert.equal(v.likelyShort, true);
  assert.equal(v.ageDays, 10);
  assert.equal(v.viewsPerDay, 100_000);
  assert.equal(v.likeRatePercent, 4);
  assert.equal(v.url, "https://www.youtube.com/watch?v=aaaaaaaaaaa");
});

test("channel_overview resolves a handle with a single cheap channels.list call", async () => {
  const { fetcher, calls } = mockFetch({ channels: () => ({ items: [channelItem] }) });
  const result = await executeAgentYoutubeToolCall({ callId: "c", name: "agent_youtube", arguments: { action: "channel_overview", target: "@MrBeast", limit: 1, sort: "recent", searchType: "channel" } }, config, fetcher, now) as any;
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get("forHandle"), "@MrBeast");
  assert.equal(calls[0].searchParams.get("key"), "KEY");
  assert.equal(result.channel.subscriberCount, 400_000_000);
  assert.equal(result.channel.url, "https://www.youtube.com/@MrBeast");
  assert.match(result.notes[0], /Private analytics/);
});

test("channel_videos reads the uploads playlist then batches video statistics, and ranks by views", async () => {
  const ids = Array.from({ length: 120 }, (_, i) => `v${String(i).padStart(10, "0")}`);
  const { fetcher, calls } = mockFetch({
    channels: () => ({ items: [channelItem] }),
    playlistItems: (url) => {
      const token = url.searchParams.get("pageToken");
      const start = token ? Number(token) : 0;
      const slice = ids.slice(start, start + 50);
      return { items: slice.map((id) => ({ contentDetails: { videoId: id } })), nextPageToken: start + 50 < ids.length ? String(start + 50) : undefined };
    },
    videos: (url) => ({ items: (url.searchParams.get("id") ?? "").split(",").map((id, i) => videoItem(id, 1000 + Number(id.slice(1)) * 10, `2026-0${1 + (i % 9)}-15T00:00:00Z`)) }),
  });
  const result = await executeAgentYoutubeToolCall({ callId: "c", name: "agent_youtube", arguments: { action: "channel_videos", target: "@MrBeast", limit: 5, sort: "most_viewed", searchType: "video" } }, config, fetcher, now) as any;
  assert.equal(result.ok, true);
  assert.equal(result.scannedUploads, 120);
  assert.equal(result.videos.length, 5);
  assert.equal(result.videos[0].id, ids[119]);
  assert.ok(result.videos[0].viewCount >= result.videos[4].viewCount);
  assert.equal(calls.filter((c) => c.pathname.endsWith("/search")).length, 0, "no 100-unit search call is needed");
  assert.ok(result.summary.medianViews > 0);
  assert.match(result.notes.join(" "), /scanned/);
  const sources = collectYoutubeSources(result);
  assert.ok(sources.some((s) => s.url === "https://www.youtube.com/@MrBeast"));
  assert.ok(sources.every((s) => s.url.startsWith("https://www.youtube.com/")));
});

test("video_details returns tags, description and comments, and tolerates disabled comments", async () => {
  const item = videoItem("dQw4w9WgXcQ", 5000, "2026-11-01T00:00:00Z");
  (item.snippet as any).description = "Description text";
  (item.snippet as any).tags = ["a", "b"];
  const { fetcher } = mockFetch({
    videos: () => ({ items: [item] }),
    commentThreads: () => ({ status: 403, body: { error: { errors: [{ reason: "commentsDisabled" }] } } }),
  });
  const result = await executeAgentYoutubeToolCall({ callId: "c", name: "agent_youtube", arguments: { action: "video_details", target: "https://youtu.be/dQw4w9WgXcQ", limit: 1, sort: "recent", searchType: "video" } }, config, fetcher, now) as any;
  assert.equal(result.ok, true);
  assert.deepEqual(result.videos[0].tags, ["a", "b"]);
  assert.deepEqual(result.topComments, []);
});

test("quota, invalid key and missing config return honest structured errors", async () => {
  const quota = mockFetch({ channels: () => ({ status: 403, body: { error: { errors: [{ reason: "quotaExceeded" }] } } }) });
  const call = { callId: "c", name: "agent_youtube" as const, arguments: { action: "channel_overview", target: "@x_channel", limit: 1, sort: "recent", searchType: "channel" } };
  assert.equal(((await executeAgentYoutubeToolCall(call, config, quota.fetcher, now)) as any).code, "YOUTUBE_QUOTA_EXCEEDED");
  const bad = mockFetch({ channels: () => ({ status: 400, body: { error: { errors: [{ reason: "keyInvalid" }] } } }) });
  assert.equal(((await executeAgentYoutubeToolCall(call, config, bad.fetcher, now)) as any).code, "YOUTUBE_KEY_INVALID");
  const empty = mockFetch({ channels: () => ({ items: [] }) });
  assert.equal(((await executeAgentYoutubeToolCall(call, config, empty.fetcher, now)) as any).code, "YOUTUBE_NOT_FOUND");
  assert.equal(((await executeAgentYoutubeToolCall(call, null)) as any).code, "YOUTUBE_NOT_CONFIGURED");
});

test("plain-name targets fall back to one search then channels.list", async () => {
  const { fetcher, calls } = mockFetch({
    search: () => ({ items: [{ id: { channelId: channelItem.id } }] }),
    channels: () => ({ items: [channelItem] }),
  });
  const result = await executeAgentYoutubeToolCall({ callId: "c", name: "agent_youtube", arguments: { action: "channel_overview", target: "Mr Beast", limit: 1, sort: "recent", searchType: "channel" } }, config, fetcher, now) as any;
  assert.equal(result.ok, true);
  assert.deepEqual(calls.map((c) => c.pathname.split("/").pop()), ["search", "channels"]);
});

test("summaries and tool-call parsing", () => {
  const s = summarizeVideos([
    { id: "a", viewCount: 100, durationSeconds: 600, publishedAt: "2026-01-01T00:00:00Z", likelyShort: false },
    { id: "b", viewCount: 900, durationSeconds: 60, publishedAt: "2026-02-01T00:00:00Z", likelyShort: true },
    { id: "c", viewCount: 300, durationSeconds: 700, publishedAt: "2026-03-01T00:00:00Z", likelyShort: false },
  ]);
  assert.equal(s.medianViews, 300);
  assert.equal(s.topVideoId, "b");
  assert.equal(s.shortsShare, 0.33);
  assert.ok((s.uploadsPerMonth ?? 0) > 0);
  const calls = parseAgentYoutubeToolCalls([{ type: "function_call", name: "agent_youtube", call_id: "x", arguments: "{\"action\":\"search\"}" }, { type: "function_call", name: "other", call_id: "y", arguments: "{}" }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].arguments.action, "search");
});
