import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeCitedMarkdownLinks } from "../../src/server/agent-response-validator.js";

test("only 3-to-8-word HTTPS links listed in this response citation block survive", () => {
  const response = {
    summaryText: "See the [official tax guidance](https://official.example/policy).",
    blocks: [
      {
        id: "p1",
        type: "paragraph",
        text: [
          "Read the [official tax guidance](https://official.example/policy).",
          "Ignore the [unlisted source link](https://other.example/page).",
          "Do not open the [plain HTTP source](http://official.example/policy).",
          "This [entire sentence is far too long to be one linked phrase](https://official.example/policy).",
        ].join(" "),
      },
      {
        id: "cite1",
        type: "citation",
        citation: {
          text: "The rule is documented by the source.",
          sources: [{
            id: "source1",
            title: "Official policy",
            url: "https://official.example/policy",
            domain: "official.example",
          }],
        },
      },
    ],
  };

  const sanitized = sanitizeCitedMarkdownLinks(response) as typeof response;
  assert.match(sanitized.blocks[0]!.text, /\[official tax guidance\]\(https:\/\/official\.example\/policy\)/);
  assert.match(sanitized.blocks[0]!.text, /Ignore the unlisted source link\./);
  assert.match(sanitized.blocks[0]!.text, /Do not open the plain HTTP source\./);
  assert.match(sanitized.blocks[0]!.text, /This entire sentence is far too long to be one linked phrase\./);
  assert.match(sanitized.summaryText, /\[official tax guidance\]\(https:\/\/official\.example\/policy\)/);
});

test("links are stripped when a response has no citation block", () => {
  const sanitized = sanitizeCitedMarkdownLinks({
    blocks: [{ id: "p1", type: "paragraph", text: "See the [useful source phrase](https://source.example)." }],
  }) as { blocks: Array<{ text: string }> };
  assert.equal(sanitized.blocks[0]!.text, "See the useful source phrase.");
});

test("code content is not treated as a cited prose link", () => {
  const code = "[useful source phrase](https://unlisted.example)";
  const sanitized = sanitizeCitedMarkdownLinks({
    blocks: [{ id: "code1", type: "code", codeBlock: { language: "markdown", content: code } }],
  }) as { blocks: Array<{ codeBlock: { content: string } }> };
  assert.equal(sanitized.blocks[0]!.codeBlock.content, code);
});
