import test from "node:test";
import assert from "node:assert/strict";
import { pruneEmptyBlocks } from "../../src/server/agent-response-validator.js";

const paragraph = {
  id: "opening", type: "paragraph", title: null, tone: "normal",
  text: "A response summary.", fallbackText: "A response summary.",
};

test("prunes empty tables, text, lists, charts, diagrams, metrics, options, copy cards and code", () => {
  const input = {
    summaryText: "Recovered summary",
    blocks: [
      paragraph,
      { id: "empty-table", type: "table", headers: [], rows: [] },
      { id: "empty-paragraph", type: "paragraph", text: "  " },
      { id: "empty-heading", type: "heading", text: "" },
      { id: "empty-list", type: "list", items: [] },
      { id: "empty-checklist", type: "checklist", checklist: { items: [] } },
      { id: "empty-chart", type: "chart", chart: { series: [] } },
      { id: "empty-diagram", type: "diagram", diagram: { nodes: [] } },
      { id: "empty-metrics", type: "metrics", metrics: [] },
      { id: "empty-options", type: "options", options: { choices: [] } },
      { id: "empty-copy", type: "copy_card", copy: { text: " " } },
      { id: "empty-code", type: "code", codeBlock: { content: "" } },
      { id: "valid-table", type: "table", headers: ["Name"], rows: [["Example"]] },
    ],
  };
  const pruned = pruneEmptyBlocks(input);
  assert.deepEqual((pruned.blocks as Array<{id:string}>).map((item) => item.id), ["opening", "valid-table"]);
});

test("prepends a paragraph when the first surviving block is not paragraph or heading", () => {
  const pruned = pruneEmptyBlocks({
    summaryText: "Context before the chart.",
    blocks: [{ id: "chart", type: "chart", chart: { series: [{ points: [{ value: 1 }] }] } }],
  });
  assert.equal((pruned.blocks as Array<{type:string}>)[0].type, "paragraph");
  assert.equal((pruned.blocks as Array<{type:string}>)[0].text, "Context before the chart.");
});

test("replaces a response whose blocks are all empty with a summary paragraph", () => {
  const pruned = pruneEmptyBlocks({ summaryText: "Useful fallback", blocks: [{ id: "empty", type: "table", headers: [], rows: [] }] });
  assert.equal((pruned.blocks as Array<{type:string}>).length, 1);
  assert.equal((pruned.blocks as Array<{type:string}>)[0].type, "paragraph");
});

test("uses a safe opening paragraph when summaryText is blank", () => {
  const pruned = pruneEmptyBlocks({ summaryText: " ", blocks: [] });
  assert.equal((pruned.blocks as Array<{text:string}>)[0].text, "Here is the result.");
});
