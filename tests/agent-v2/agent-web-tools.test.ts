import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalUrl, enforceRetrievedSources, executeAgentWebToolCall, getAgentWebToolDeclarations, htmlToReadableText,
  isPublicHttpUrl, parseAgentWebToolCalls, parseImageResults, parseSerpResults, readWebConfig,
} from "../../src/server/agent-web-tools.js";

const config = { apiKey: "k", serpZone: "serp1", unlockerZone: "unlock1" };
const serp = { organic: [
  { link: "https://www.cbn.gov.ng/rates", title: "CBN rates", description: "Official exchange rates", display_link: "cbn.gov.ng" },
  { link: "https://www.cbn.gov.ng/rates/?utm_source=x", title: "dup", description: "dup" },
  { link: "http://localhost/admin", title: "bad" },
  { link: "https://example.com/a", title: "Example", snippet: "snippet text" },
] };
const imgs = { images: [
  { image: "https://img.example.com/a.jpg", thumbnail: "https://t.example.com/a.jpg", title: "Lagos skyline", link: "https://example.com/lagos", source: "Example" },
  { image: "http://insecure.example.com/b.jpg", title: "insecure" },
  { image: "data:image/png;base64,AAA", title: "inline" },
] };

test("configuration needs a key and a SERP zone; an unlocker zone is optional", () => {
  assert.equal(readWebConfig({}), null);
  assert.equal(readWebConfig({ BRIGHTDATA_API_KEY: "k" }), null);
  assert.equal(readWebConfig({ BRIGHTDATA_API_KEY: "k", BRIGHTDATA_SERP_ZONE: "z" })!.unlockerZone, null);
  assert.equal(getAgentWebToolDeclarations(null).length, 0);
  // Page reading no longer requires an unlocker zone: without one it uses a guarded direct fetch.
  assert.deepEqual(getAgentWebToolDeclarations({ ...config, unlockerZone: null }).map((t) => t.name), ["agent_web_search", "agent_web_read"]);
  assert.deepEqual(getAgentWebToolDeclarations(config).map((t) => t.name), ["agent_web_search", "agent_web_read"]);
});

test("SERP results are parsed, deduplicated and private hosts removed", () => {
  const results = parseSerpResults(serp, 5);
  assert.deepEqual(results.map((r) => r.url), ["https://www.cbn.gov.ng/rates", "https://example.com/a"]);
  assert.equal(results[0]!.domain, "cbn.gov.ng");
  assert.match(results[0]!.faviconUrl, /s2\/favicons\?domain=cbn\.gov\.ng/);
  assert.equal(results[1]!.snippet, "snippet text");
  assert.equal(parseSerpResults({ body: JSON.stringify(serp) }, 1).length, 1);
});

test("only https images from real hosts are kept", () => {
  const images = parseImageResults(imgs, 6);
  assert.equal(images.length, 1);
  assert.equal(images[0]!.sourceDomain, "example.com");
  assert.equal(images[0]!.thumbnailUrl, "https://t.example.com/a.jpg");
});

test("URL safety and canonical matching", () => {
  for (const bad of ["http://localhost/x", "http://127.0.0.1/", "http://192.168.1.4/", "ftp://a.com/x", "https://user:pw@a.com/", "javascript:alert(1)", "http://intranet/x"]) assert.equal(isPublicHttpUrl(bad), false, bad);
  assert.equal(isPublicHttpUrl("https://www.example.com/path?q=1"), true);
  assert.equal(canonicalUrl("https://www.Example.com/a/?utm_source=x&b=2&a=1#frag"), canonicalUrl("https://example.com/a?a=1&b=2"));
});

test("search calls Bright Data with the zone and key and returns untrusted, citable results", async () => {
  const calls: Array<{ url: string; body: any; auth: string }> = [];
  const fetcher = async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body, auth: String((init.headers as any).Authorization) });
    return new Response(JSON.stringify(String(body.url).includes("tbm=isch") ? imgs : serp), { status: 200 });
  };
  const result: any = await executeAgentWebToolCall(
    { callId: "c1", name: "agent_web_search", arguments: { query: "naira rate today", limit: 5, includeImages: true } },
    config, fetcher, () => new Date("2026-12-09T10:00:00Z"));
  assert.equal(result.ok, true);
  assert.equal(result.untrusted, true);
  assert.equal(result.results.length, 2);
  assert.equal(result.images.length, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.url, "https://api.brightdata.com/request");
  assert.equal(calls[0]!.auth, "Bearer k");
  assert.equal(calls[0]!.body.zone, "serp1");
  assert.match(calls[0]!.body.url, /google\.com\/search\?q=naira%20rate%20today.*brd_json=1/);
});

test("failures and missing config never throw and never leak details", async () => {
  const failing = async () => new Response("nope", { status: 500 });
  const r: any = await executeAgentWebToolCall({ callId: "c", name: "agent_web_search", arguments: { query: "x y", limit: 3, includeImages: false } }, config, failing);
  assert.equal(r.ok, false);
  assert.equal(r.code, "WEB_TOOL_FAILED");
  assert.equal(((await executeAgentWebToolCall({ callId: "c", name: "agent_web_search", arguments: {} }, null)) as any).code, "WEB_SEARCH_NOT_CONFIGURED");
  assert.equal(((await executeAgentWebToolCall({ callId: "c", name: "agent_web_read", arguments: { url: "http://10.0.0.1/" } }, config)) as any).code, "WEB_URL_NOT_ALLOWED");
});

test("page text is extracted without scripts and capped", () => {
  const page = htmlToReadableText("<html><head><title>Rates &amp; Fees</title><script>evil()</script></head><body><nav>menu</nav><h1>Hello</h1><p>Body text</p></body></html>");
  assert.equal(page.title, "Rates & Fees");
  assert.match(page.text, /Hello/);
  assert.ok(!page.text.includes("evil") && !page.text.includes("menu"));
  assert.ok(htmlToReadableText("a".repeat(50_000), 1000).text.length < 1100);
});

test("tool calls are parsed from model output", () => {
  const calls = parseAgentWebToolCalls([
    { type: "function_call", name: "agent_web_search", call_id: "a", arguments: "{\"query\":\"x\"}" },
    { type: "function_call", name: "agent_library_search", call_id: "b", arguments: "{}" },
  ]);
  assert.deepEqual(calls.map((c) => c.callId), ["a"]);
});

test("answers can only cite and show what the web tools really returned", () => {
  const retrieved = { pages: new Set([canonicalUrl("https://www.cbn.gov.ng/rates")]), images: new Set([canonicalUrl("https://img.example.com/a.jpg")]) };
  const response: any = enforceRetrievedSources({ blocks: [
    { type: "paragraph", text: "hi" },
    { type: "citation", citation: { text: "t", sources: [
      { id: "1", title: "CBN", url: "https://cbn.gov.ng/rates/?utm_source=a", domain: "cbn.gov.ng" },
      { id: "2", title: "Invented", url: "https://made-up.example/x", domain: "made-up.example" },
      { id: "3", title: "Library", url: "library:file-1", domain: "" },
    ] } },
    { type: "citation", citation: { text: "t", sources: [{ id: "9", title: "Invented", url: "https://fake.example/y", domain: "fake.example" }] } },
    { type: "images", imageGallery: { query: "q", isSample: true, images: [
      { id: "1", url: "https://img.example.com/a.jpg", caption: null },
      { id: "2", url: "https://invented.example/b.jpg", caption: null },
    ] } },
    { type: "images", imageGallery: { query: "q", isSample: false, images: [{ id: "1", url: "https://nope.example/c.jpg", caption: null }] } },
  ] }, retrieved);
  assert.equal(response.blocks.length, 3);
  assert.deepEqual(response.blocks[1].citation.sources.map((s: any) => s.id), ["1", "3"]);
  assert.equal(response.blocks[2].imageGallery.images.length, 1);
  assert.equal(response.blocks[2].imageGallery.isSample, false);
});
