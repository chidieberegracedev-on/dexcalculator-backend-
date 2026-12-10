import test from "node:test";
import assert from "node:assert/strict";
import { createThrottledTextWriter, extractStreamableText, parsePartialJson, readResponsesStream } from "../../src/server/agent-stream.js";

const full = JSON.stringify({ summaryText: "Hi", blocks: [
  { id: "a", type: "heading", text: "Plan", level: 2 },
  { id: "b", type: "paragraph", text: "Hello \"world\"\nline two" },
  { id: "c", type: "table", rows: [["x"]] },
] });

test("every prefix of a response parses or yields nothing, never throws", () => {
  for (let i = 0; i <= full.length; i += 1) {
    assert.doesNotThrow(() => extractStreamableText(full.slice(0, i)));
  }
  assert.equal(extractStreamableText(full), "## Plan\n\nHello \"world\"\nline two");
});

test("text grows monotonically while the JSON is still arriving", () => {
  let previous = "";
  for (let i = 0; i <= full.length; i += 1) {
    const text = extractStreamableText(full.slice(0, i));
    assert.ok(text.startsWith(previous.slice(0, Math.max(0, previous.length - 1))) || text.length >= previous.length - 1, `regressed at ${i}`);
    if (text.length > previous.length) previous = text;
  }
  assert.equal(previous.length, extractStreamableText(full).length);
});

test("partial strings, dangling keys and trailing commas are repaired", () => {
  assert.deepEqual(parsePartialJson('{"blocks":[{"type":"paragraph","text":"Hel'), { blocks: [{ type: "paragraph", text: "Hel" }] });
  assert.deepEqual(parsePartialJson('{"a":1,"b"'), { a: 1 });
  assert.deepEqual(parsePartialJson('{"a":[1,2,'), { a: [1, 2] });
  assert.equal(parsePartialJson(""), null);
  assert.equal(extractStreamableText('{"blocks":[{"type":"paragraph","text":"Hi \\'), "Hi ");
});

test("the writer throttles bursts but always flushes the final text", async () => {
  const written: string[] = [];
  let clock = 0;
  const writer = createThrottledTextWriter({ write: async (t) => { written.push(t); }, now: () => clock, minIntervalMs: 200, minGrowthChars: 50 });
  writer.push("Hello"); clock += 50;
  writer.push("Hello wor"); clock += 50;
  writer.push("Hello world"); clock += 300;
  writer.push("Hello world, this is the answer");
  await writer.flush("Hello world, this is the answer.");
  assert.deepEqual(written, ["Hello", "Hello world, this is the answer", "Hello world, this is the answer."]);
});

test("the SSE reader reports output text and returns the completed response", async () => {
  const sse = [
    `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "{\"a\":" })}\n\n`,
    `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "1}" })}\n\n`,
    `data: ${JSON.stringify({ type: "response.completed", response: { id: "resp_1", status: "completed" } })}\n\n`,
  ].join("");
  const seen: string[] = [];
  const result = await readResponsesStream<{ id: string }>(new Response(sse), (raw) => seen.push(raw));
  assert.equal(result.finalResponse.id, "resp_1");
  assert.deepEqual(seen, ["{\"a\":", "{\"a\":1}"]);
  await assert.rejects(readResponsesStream(new Response("data: {\"type\":\"error\",\"error\":{\"message\":\"boom\"}}\n\n"), () => undefined), /boom/);
});
