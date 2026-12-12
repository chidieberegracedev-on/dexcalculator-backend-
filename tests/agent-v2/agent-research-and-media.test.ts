import test from "node:test";
import assert from "node:assert/strict";
import { readResearchBudget, researchStop } from "../../src/server/agent-research-budget.js";
import { executeAgentWebToolCall, extractPage, isPrivateIp, enforceRetrievedSources, canonicalUrl } from "../../src/server/agent-web-tools.js";
import { normalizeMediaList } from "../../src/server/agent-android-renderer-adapter.js";
import { validateAgentResponse } from "../../src/server/agent-response-validator.js";

test("research budget has sensible defaults, env overrides and a graceful stop reason", () => {
  const b = readResearchBudget({});
  assert.deepEqual(b, { maxRounds: 14, maxToolCalls: 48, maxMs: 45_000 });
  assert.equal(readResearchBudget({ AGENT_RESEARCH_MAX_ROUNDS: "30", AGENT_RESEARCH_BUDGET_MS: "90000" }).maxRounds, 30);
  assert.equal(readResearchBudget({ AGENT_RESEARCH_MAX_ROUNDS: "abc" }).maxRounds, 14);
  const start = 1_000_000;
  assert.equal(researchStop(b, { rounds: 0, toolCalls: 0, startedAtMs: start }, start + 999_999, 6), null, "the first round always runs");
  assert.equal(researchStop(b, { rounds: 5, toolCalls: 20, startedAtMs: start }, start + 10_000, 6), null);
  assert.equal(researchStop(b, { rounds: 14, toolCalls: 20, startedAtMs: start }, start + 10_000, 2), "rounds");
  assert.equal(researchStop(b, { rounds: 5, toolCalls: 46, startedAtMs: start }, start + 10_000, 4), "tool_calls");
  assert.equal(researchStop(b, { rounds: 5, toolCalls: 20, startedAtMs: start }, start + 46_000, 1), "time");
});

test("private and reserved addresses are rejected for direct page reads", () => {
  for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.16.5.4", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});

const noZone = { apiKey: "k", serpZone: "s", unlockerZone: null };
const page = `<html><head><title>Example Report</title><meta name="description" content="A short summary."><meta property="og:image" content="/img/hero.jpg"></head>
<body><nav>menu</nav><main><h1>Heading</h1><p>${"Useful sentence. ".repeat(50)}</p><a href="/deep/analysis-of-the-numbers">Analysis of the numbers in depth</a><a href="https://other.example.org/data">Open data tables from the source</a></main></body></html>`;

test("without an unlocker zone a page is read with a guarded direct fetch and returns links, image and paging", async () => {
  const fetcher = async () => new Response(page, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  const r: any = await executeAgentWebToolCall({ callId: "c", name: "agent_web_read", arguments: { url: "https://example.com/report", offset: 0 } }, noZone, fetcher, undefined, async () => ["93.184.216.34"]);
  assert.equal(r.ok, true);
  assert.equal(r.via, "direct");
  assert.equal(r.title, "Example Report");
  assert.equal(r.description, "A short summary.");
  assert.equal(r.imageUrl, "https://example.com/img/hero.jpg");
  assert.ok(r.links.some((l: any) => l.url === "https://example.com/deep/analysis-of-the-numbers"));
  assert.ok(r.text.includes("Useful sentence."));
});

test("direct reads refuse hosts that resolve privately and redirects that lead there", async () => {
  const never = async () => { throw new Error("must not fetch"); };
  const r1: any = await executeAgentWebToolCall({ callId: "c", name: "agent_web_read", arguments: { url: "https://sneaky.example.com/", offset: 0 } }, noZone, never as any, undefined, async () => ["10.1.2.3"]);
  assert.equal(r1.code, "WEB_URL_NOT_ALLOWED");
  let hops = 0;
  const redirecting = async () => { hops += 1; return new Response("", { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }); };
  const r2: any = await executeAgentWebToolCall({ callId: "c", name: "agent_web_read", arguments: { url: "https://example.com/", offset: 0 } }, noZone, redirecting, undefined, async () => ["93.184.216.34"]);
  assert.equal(r2.code, "WEB_URL_NOT_ALLOWED");
  assert.equal(hops, 1);
});

test("long pages are paged with nextOffset", () => {
  const html = `<html><title>T</title><body><p>${"word ".repeat(10_000)}</p></body></html>`;
  const first = extractPage(html, "https://example.com/", 0, 5_000);
  assert.equal(first.text.length, 5_000);
  assert.equal(first.nextOffset, 5_000);
  const second = extractPage(html, "https://example.com/", first.nextOffset!, 60_000);
  assert.equal(second.nextOffset, null);
});

test("media_list is normalised: https images only, bounded text, sensible defaults", () => {
  const out: any = normalizeMediaList({ layout: "weird", items: [
    { id: "a", title: "T".repeat(300), text: "ok", imageUrl: "http://insecure.example/x.jpg", imageAlt: "alt", sourceUrl: "https://example.com/p", sourceLabel: "example.com", badge: "Top", size: "huge" },
    { id: "b", title: "", text: "", imageUrl: "https://ok.example/x.jpg" },
    { title: "Third", text: "x", imageUrl: "https://ok.example/y.jpg" },
  ] });
  assert.equal(out.layout, "thumbnails");
  assert.equal(out.items.length, 2);
  assert.equal(out.items[0].title.length, 160);
  assert.equal(out.items[0].imageUrl, null);
  assert.equal(out.items[0].size, "small");
  assert.equal(out.items[1].imageUrl, "https://ok.example/y.jpg");
});

test("media_list images and links that no tool returned are removed, real ones kept", () => {
  const retrieved = { pages: new Set([canonicalUrl("https://example.com/p")]), images: new Set([canonicalUrl("https://img.example.com/real.jpg")]) };
  const response = { blocks: [{ id: "m", type: "media_list", title: null, fallbackText: null, mediaList: { layout: "thumbnails", items: [
    { id: "1", title: "Real", text: "t", imageUrl: "https://img.example.com/real.jpg", imageAlt: "", sourceUrl: "https://example.com/p", sourceLabel: null, badge: null, size: "small" },
    { id: "2", title: "Invented", text: "t", imageUrl: "https://img.example.com/invented.jpg", imageAlt: "", sourceUrl: "https://fake.example/page", sourceLabel: null, badge: null, size: "small" },
  ] } }] };
  const items = (enforceRetrievedSources(response, retrieved).blocks as any[])[0].mediaList.items;
  assert.equal(items[0].imageUrl, "https://img.example.com/real.jpg");
  assert.equal(items[0].sourceUrl, "https://example.com/p");
  assert.equal(items[1].imageUrl, null);
  assert.equal(items[1].sourceUrl, null);
  assert.equal(items.length, 2, "the point itself is kept; only the unverified media is removed");
});

test("a media_list block validates against the strict response schema", () => {
  const result = validateAgentResponse({ version: "1.0", schemaVersion: "1.0", mode: "answer", title: null, summaryText: "s", blocks: [
    { id: "p", type: "paragraph", text: "x", tone: "normal", title: null, fallbackText: null },
    { id: "m", type: "media_list", title: null, fallbackText: null, mediaList: { layout: "feature", items: [{ id: "1", title: "A", text: "b", imageUrl: null, imageAlt: "", sourceUrl: null, sourceLabel: null, badge: null, size: "large" }] } },
  ], continuationSuggestions: [], continuationChips: [], isPartial: false, partialReason: null });
  assert.equal(result.valid, true, result.errors.join("; "));
});
