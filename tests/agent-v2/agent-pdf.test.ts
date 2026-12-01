import test from "node:test";
import assert from "node:assert/strict";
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

test("PDF renderer paginates to the content length", () => {
  const pdf = renderMarkdownToPdf(guide, { title: "Saving for Your Dream Home" });
  const source = pdf.toString("ascii");
  assert.ok(source.startsWith("%PDF-1.4"));
  const pageCount = Number(source.match(/\/Count (\d+)/)?.[1] ?? 0);
  assert.ok(pageCount >= 1);
  assert.equal((source.match(/\/Type \/Page\b/g) ?? []).length, pageCount);
  assert.ok(source.endsWith("%%EOF\n"));
});

test("PDF renderer supports documents longer than three pages", () => {
  const longDocument = Array.from({ length: 260 }, (_, index) =>
    "Section " + (index + 1) + ": This is a deliberately long line of document content used to verify automatic page splitting without a three-page ceiling."
  ).join("\n");
  const pdf = renderMarkdownToPdf(longDocument, { title: "Long document" });
  const source = pdf.toString("ascii");
  const pageCount = Number(source.match(/\/Count (\d+)/)?.[1] ?? 0);
  assert.ok(pageCount > 3, "Expected more than three pages, received " + pageCount);
  assert.equal((source.match(/\/Type \/Page\b/g) ?? []).length, pageCount);
});

test("PDF build creates a base64 PDF download artifact rather than a Markdown download", () => {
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
  assert.equal(block.encoding, "base64");
  const pdf = Buffer.from(String(block.content), "base64").toString("ascii");
  assert.ok(pdf.startsWith("%PDF-1.4"));
  const pageCount = Number(pdf.match(/\/Count (\d+)/)?.[1] ?? 0);
  assert.ok(pageCount >= 1);
  assert.equal((pdf.match(/\/Type \/Page\b/g) ?? []).length, pageCount);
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
