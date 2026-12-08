import test from "node:test";
import assert from "node:assert/strict";
import { convertDownloadSource } from "../../src/server/agent-office-converters.js";
import { renderMarkdownToPdf } from "../../src/server/agent-pdf.js";
import { createAgentBuildStructuredResponse, validateAgentBuildPlan } from "../../src/server/agent-build.js";

const guide = [
  "# Saving for Your Dream Home",
  "",
  "## 1. Define the target",
  "Estimate a realistic purchase price, deposit, closing costs, legal fees and a separate emergency reserve.",
  "",
  "## 2. Build a monthly savings plan",
  "Choose a monthly amount that fits after essential expenses. Automate the transfer on payday and keep the money separate from daily spending.",
  "",
  "## 3. Reduce avoidable costs",
  "- Track spending for thirty days.",
  "- Review subscriptions and recurring charges.",
  "- Plan meals and larger purchases.",
  "- Avoid borrowing for non-essential purchases.",
  "",
  "## 4. Protect the savings",
  "Use an account with suitable access and risk for the time horizon. Check fees and withdrawal conditions before choosing a product.",
  "",
  "## 5. Review every month",
  "Compare actual savings with the target, update the forecast and adjust the contribution when income or costs change.",
  "",
  "## 6. Practical checklist",
  "- Write down the target amount and date.",
  "- Set an affordable monthly contribution.",
  "- Automate transfers.",
  "- Keep an emergency reserve.",
  "- Review progress monthly.",
].join("\n");

function pageCount(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
}

test("PDF renderer produces a valid PDF sized to its content", () => {
  const pdf = renderMarkdownToPdf(guide, { title: "Saving for Your Dream Home" });
  const source = pdf.toString("latin1");
  assert.ok(source.startsWith("%PDF-1.4"));
  assert.ok(source.endsWith("%%EOF\n"));
  assert.equal(pageCount(pdf), 1);
  assert.match(source, /\/Count 1/);
  assert.match(source, /Page 1 of 1/);
});

test("PDF renderer paginates long documents instead of rejecting them", () => {
  const long = Array.from({ length: 40 }, (_, index) =>
    `## Section ${index + 1}\n${"Plan your budget carefully and review every month. ".repeat(12)}\n- First point\n- Second point\n1. Step one\n2. Step two`).join("\n\n");
  const pdf = renderMarkdownToPdf(long, { title: "Long guide" });
  const pages = pageCount(pdf);
  assert.ok(pages >= 8, `expected a long document to need many pages, got ${pages}`);
  assert.match(pdf.toString("latin1"), new RegExp(`/Count ${pages}`));
  assert.match(pdf.toString("latin1"), new RegExp(`Page ${pages} of ${pages}`));
});

test("PDF renderer handles code, tables, dividers and non-ASCII text", () => {
  const md = "# Title\n\n```bash\nsupabase functions deploy x --no-verify-jwt\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\nPrice is \u20a6500 \u2014 caf\u00e9 \u2192 done \u{1F600}";
  const pdf = renderMarkdownToPdf(md, { title: "Title" });
  assert.equal(pageCount(pdf), 1);
  assert.match(pdf.toString("latin1"), /\(NGN\)/);
  assert.match(pdf.toString("latin1"), /\(500\)/);
});

test("PDF renderer rejects empty and absurdly long documents", () => {
  assert.throws(() => renderMarkdownToPdf("  \n ", { title: "x" }), /PDF_DOCUMENT_EMPTY/);
  const huge = "Paragraph text. ".repeat(40000);
  assert.throws(() => renderMarkdownToPdf(huge, { title: "x", maxPages: 5 }), /PDF_CONTENT_TOO_LONG/);
});

test("PDF build emits a valid markdown->pdf download block for the artifact materializer", () => {
  const plan = validateAgentBuildPlan({
    outputType: "pdf",
    title: "Saving for Your Dream Home",
    description: "A short practical savings guide.",
    entryFile: "dream-home-guide.md",
    files: [{
      path: "dream-home-guide.md",
      contentType: "text/markdown",
      purpose: "Source content for the generated PDF.",
    }],
  });
  const result = createAgentBuildStructuredResponse(plan, [{
    ...plan.files[0]!,
    content: guide,
  }], "pdf-stable-block-id");
  const block = (result.blocks as Array<Record<string, unknown>>)[0]!;
  assert.equal(block.type, "download");
  assert.equal(block.mime, "application/pdf");
  assert.equal(block.name, "saving-for-your-dream-home.pdf");
  assert.equal(block.format, "pdf");
  assert.equal(block.sourceFormat, "markdown");
  assert.equal(block.encoding, "utf8");
  assert.equal(block.content, guide);
  // The materializer turns this source into real PDF bytes.
  const converted = convertDownloadSource({
    format: "pdf", sourceFormat: "markdown", content: String(block.content),
    title: "Saving for Your Dream Home", fileName: String(block.name),
  });
  const pdf = Buffer.from(converted.bytes).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.match(pdf, /\/Count 1/);
});

test("the PDF build block survives strict validation in canonical shape (no 'PDF not verified' repair)", async () => {
  const { createValidatedAssistantResponse } = await import("../../src/server/agent-runtime.js");
  const block = {
    id: "b2", type: "download", title: "T", fallbackText: null, name: "t.pdf", format: "pdf",
    sourceFormat: "markdown", mime: "application/pdf", size: "", content: "# Hello", encoding: "utf8",
    url: null, artifactId: null, downloadUrl: null, byteSize: 0, downloadExpiresInSeconds: 0,
  };
  const result: any = await createValidatedAssistantResponse({
    text: JSON.stringify({ summaryText: "ready", blocks: [block] }),
    responseId: null, clientContext: {}, db: {} as never, runId: "r", userId: "u",
  });
  const download = result.blocks.find((item: any) => item.type === "download");
  assert.ok(download, "download block must survive validation");
  // Canonical (un-nested) fields are what the artifact materializer reads.
  assert.equal(download.content, "# Hello");
  assert.equal(download.format, "pdf");
  assert.ok(!result.blocks.some((item: any) => item.type === "partial_result"));
});

test("website blocks stay canonical until artifacts are saved (html is not nested away)", async () => {
  const { createValidatedAssistantResponse } = await import("../../src/server/agent-runtime.js");
  const block = {
    id: "w1", type: "website", title: "Site", fallbackText: null, description: "d",
    html: "<!doctype html><html><body>hi</body></html>", entryFile: "index.html", files: [],
    devices: ["phone", "tablet", "desktop"], height: null, artifactId: null, previewUrl: null,
    downloadUrl: null, fileCount: 0, byteSize: 0, downloadExpiresInSeconds: 0,
  };
  const result: any = await createValidatedAssistantResponse({
    text: JSON.stringify({ summaryText: "ready", blocks: [block] }),
    responseId: null, clientContext: {}, db: {} as never, runId: "r", userId: "u",
  });
  const website = result.blocks.find((item: any) => item.type === "website");
  assert.equal(website.html, block.html);
  assert.equal(website.website, undefined);
});
test("PDF plans require one Markdown or text source file", () => {
  assert.throws(() => validateAgentBuildPlan({
    outputType: "pdf",
    title: "Invalid PDF",
    description: "Wrong source type.",
    entryFile: "index.html",
    files: [{ path: "index.html", contentType: "text/html", purpose: "Not a PDF source." }],
  }), /AGENT_BUILD_PDF_SOURCE_REQUIRED/);
});
