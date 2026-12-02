import test from "node:test";
import assert from "node:assert/strict";
import {
  createAgentBuildStructuredResponse,
  parseAgentBuildFileOutput,
  validateAgentBuildPlan,
} from "../../src/server/agent-build.js";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "../../src/server/agent-response-contract.js";
import { activateAgentSkillInRoutePlan, createAgentRoutePlan, createRouteResponseSchema, inferAgentRoute } from "../../src/server/agent-routing.js";
import { getAgentSkillPackage } from "../../src/server/agent-skill-manager.js";
import { validateAgentResponse } from "../../src/server/agent-response-validator.js";

function normalized(value: Record<string, unknown>): Record<string, unknown> {
  return {
    version: "1.0",
    schemaVersion: "1.0",
    mode: "answer",
    title: null,
    summaryText: value.summaryText,
    blocks: value.blocks,
    continuationSuggestions: [],
    continuationChips: [],
    isPartial: false,
    partialReason: null,
  };
}

const twelveFilePlan = {
  outputType: "website",
  title: "A Sample Business Website",
  description: "A small responsive business website.",
  entryFile: "index.html",
  files: [
    { path: "index.html", contentType: "text/html", purpose: "Responsive entry page and navigation." },
    { path: "assets/styles.css", contentType: "text/css", purpose: "Responsive design tokens and layout." },
    { path: "assets/app.js", contentType: "application/javascript", purpose: "Navigation and contact form behavior." },
    { path: "pages/about.html", contentType: "text/html", purpose: "About page." },
    { path: "pages/services.html", contentType: "text/html", purpose: "Services page." },
    { path: "pages/contact.html", contentType: "text/html", purpose: "Contact page." },
    { path: "assets/logo.svg", contentType: "image/svg+xml", purpose: "Original vector logo." },
    { path: "data/services.json", contentType: "application/json", purpose: "Service catalogue data." },
    { path: "README.md", contentType: "text/markdown", purpose: "Project setup and file guide." },
    { path: "robots.txt", contentType: "text/plain", purpose: "Crawler access guidance." },
    { path: "sitemap.csv", contentType: "text/csv", purpose: "Page list for site maintenance." },
    { path: "LICENSE.txt", contentType: "text/plain", purpose: "Plain-text project licence notice." },
  ],
};

test("router: conceptual website explanations stay in chat while creation requests use build", () => {
  assert.equal(inferAgentRoute({ message: "Explain the difference between a static page and a browser-based application" }).route, "chat");
  assert.equal(inferAgentRoute({ message: "How do websites work?" }).route, "chat");
  assert.equal(inferAgentRoute({ message: "Create a responsive website for my business" }).route, "build");
  assert.equal(inferAgentRoute({ message: "Generate a downloadable HTML file" }).route, "build");
  assert.equal(inferAgentRoute({ message: "Create a 3 page PDF guide on how to save money for my dream house" }).route, "build");
  assert.equal(inferAgentRoute({ message: "Summarize the attached PDF report" }).route, "document");
  assert.equal(inferAgentRoute({ message: "Explain what a PDF is" }).route, "chat");
});

test("Phase 6 build plan: accepts a complete 12-file website plan", () => {
  const plan = validateAgentBuildPlan(twelveFilePlan);
  assert.equal(plan.files.length, 12);
  assert.equal(plan.entryFile, "index.html");
  assert.equal(plan.outputType, "website");
});

test("Phase 6 build plan: rejects plans with more than 12 files", () => {
  assert.throws(() => validateAgentBuildPlan({
    ...twelveFilePlan,
    files: [...twelveFilePlan.files, { path: "extra.txt", contentType: "text/plain", purpose: "Too many." }],
  }), /AGENT_BUILD_PLAN_LIMIT_INVALID/);
});

test("Phase 6 build plan: rejects parent traversal and absolute paths", () => {
  for (const path of ["../secret.txt", "/etc/passwd", "C:\\windows\\system.ini", "assets/../../secret.js", ".env", "config/.secrets"]) {
    assert.throws(() => validateAgentBuildPlan({
      ...twelveFilePlan,
      files: [{ path, contentType: "text/plain", purpose: "Invalid path." }],
      entryFile: path,
    }), /AGENT_BUILD_PATH_INVALID/);
  }
});

test("Phase 6 build plan: rejects duplicate file paths and missing entry file", () => {
  const duplicate = {
    ...twelveFilePlan,
    files: [
      { path: "index.html", contentType: "text/html", purpose: "Entry." },
      { path: "index.html", contentType: "text/html", purpose: "Duplicate." },
    ],
  };
  assert.throws(() => validateAgentBuildPlan(duplicate), /AGENT_BUILD_PLAN_FILE_INVALID/);
  assert.throws(() => validateAgentBuildPlan({
    ...twelveFilePlan,
    files: twelveFilePlan.files.slice(1),
  }), /AGENT_BUILD_ENTRY_FILE_MISSING/);
});

test("Phase 6 build plan: website and bundle require a declared HTML entry file", () => {
  assert.throws(() => validateAgentBuildPlan({
    ...twelveFilePlan,
    entryFile: "README.md",
  }), /AGENT_BUILD_ENTRY_HTML_REQUIRED/);
});

test("Phase 6 build plan: PDF output uses exactly one Markdown or text source", () => {
  const plan = validateAgentBuildPlan({
    outputType: "pdf",
    title: "Dream House Savings Guide",
    description: "A practical three-page guide.",
    entryFile: "dream-house-savings-guide.md",
    files: [{
      path: "dream-house-savings-guide.md",
      contentType: "text/markdown",
      purpose: "Content source for server-side PDF rendering.",
    }],
  });
  assert.equal(plan.outputType, "pdf");
  assert.equal(plan.files.length, 1);
  assert.throws(() => validateAgentBuildPlan({
    ...plan,
    files: [...plan.files, { path: "appendix.md", contentType: "text/markdown", purpose: "Extra file." }],
  }), /AGENT_BUILD_PDF_SOURCE_REQUIRED/);
});

test("Phase 6 build plan: download plans contain exactly one permitted file", () => {
  const plan = validateAgentBuildPlan({
    outputType: "download",
    title: "Business CSV",
    description: "A downloadable data file.",
    entryFile: "business.csv",
    files: [{ path: "business.csv", contentType: "text/csv", purpose: "CSV export." }],
  });
  assert.equal(plan.outputType, "download");
  assert.throws(() => validateAgentBuildPlan({
    ...plan,
    files: [...plan.files, { path: "extra.csv", contentType: "text/csv", purpose: "Extra." }],
  }), /AGENT_BUILD_DOWNLOAD_MUST_HAVE_ONE_FILE/);
});

test("Phase 6 marker parser: accepts the exact planned file and preserves content", () => {
  const source = "===FILE assets/styles.css===\r\n:root {\r\n  --gap: 1rem;\r\n}\r\n";
  const content = parseAgentBuildFileOutput(source, "assets/styles.css");
  assert.equal(content, ":root {\n  --gap: 1rem;\n}\n");
});

test("Phase 6 marker parser: rejects missing, mismatched and extra file markers", () => {
  assert.throws(() => parseAgentBuildFileOutput("const x = 1;", "app.js"), /AGENT_BUILD_FILE_MARKER_MISSING/);
  assert.throws(() => parseAgentBuildFileOutput("===FILE other.js===\nconst x = 1;", "app.js"), /AGENT_BUILD_FILE_PATH_MISMATCH/);
  assert.throws(() => parseAgentBuildFileOutput("===FILE app.js===\nconst x = 1;\n===FILE extra.js===\n", "app.js"), /AGENT_BUILD_UNEXPECTED_EXTRA_FILE/);
});

test("Phase 6 marker parser: rejects empty files and incomplete marker headers", () => {
  assert.throws(() => parseAgentBuildFileOutput("===FILE app.js===\n", "app.js"), /AGENT_BUILD_FILE_EMPTY/);
  assert.throws(() => parseAgentBuildFileOutput("===FILE app.js=== extra\nconst x = 1;", "app.js"), /AGENT_BUILD_FILE_MARKER_INVALID/);
});

test("Phase 6 response factory: rejects duplicate, missing and oversized generated files", () => {
  const plan = validateAgentBuildPlan({
    outputType: "bundle",
    title: "Two-file project",
    description: "A bundle with an entry and script.",
    entryFile: "index.html",
    files: [
      { path: "index.html", contentType: "text/html", purpose: "Entry." },
      { path: "app.js", contentType: "application/javascript", purpose: "Script." },
    ],
  });
  assert.throws(() => createAgentBuildStructuredResponse(plan, [
    { ...plan.files[0]!, content: "<html>one</html>" },
    { ...plan.files[0]!, content: "<html>duplicate</html>" },
  ]), /AGENT_BUILD_FILE_SET_MISMATCH/);
  assert.throws(() => createAgentBuildStructuredResponse(plan, [
    { ...plan.files[0]!, content: "<html>only one file</html>" },
  ]), /AGENT_BUILD_FILE_SET_MISMATCH/);
  assert.throws(() => createAgentBuildStructuredResponse(plan, [
    { ...plan.files[0]!, content: "x".repeat(5 * 1024 * 1024 + 1) },
    { ...plan.files[1]!, content: "console.log('ok');" },
  ]), /AGENT_BUILD_FILE_SIZE_LIMIT/);
});

test("Phase 6 response factory: website and single-download total source caps match artifact storage", () => {
  const downloadPlan = validateAgentBuildPlan({
    outputType: "download",
    title: "Large text",
    description: "One file.",
    entryFile: "large.txt",
    files: [{ path: "large.txt", contentType: "text/plain", purpose: "Test source limit." }],
  });
  assert.throws(() => createAgentBuildStructuredResponse(downloadPlan, [
    { ...downloadPlan.files[0]!, content: "x".repeat(2 * 1024 * 1024 + 1) },
  ]), /AGENT_BUILD_FILE_SIZE_LIMIT/);
});

test("Phase 6 response factory: website, bundle and download blocks preserve the Android contract", () => {
  const websitePlan = validateAgentBuildPlan(twelveFilePlan);
  const generatedWebsiteFiles = websitePlan.files.map((file) => ({
    ...file,
    content: file.path === "index.html" ? "<!doctype html><html><body>OK</body></html>" : `/* ${file.path} */`,
  }));
  const cases = [
    { route: "build" as const, value: createAgentBuildStructuredResponse(websitePlan, generatedWebsiteFiles) },
    {
      route: "build" as const,
      value: createAgentBuildStructuredResponse(validateAgentBuildPlan({
        outputType: "bundle", title: "Project bundle", description: "A source bundle.",
        entryFile: "index.html",
        files: [
          { path: "index.html", contentType: "text/html", purpose: "Entry." },
          { path: "src/main.js", contentType: "application/javascript", purpose: "Main script." },
        ],
      }), [
        { path: "index.html", contentType: "text/html", purpose: "Entry.", content: "<!doctype html><html></html>" },
        { path: "src/main.js", contentType: "application/javascript", purpose: "Main script.", content: "console.log('ok');" },
      ]),
    },
    {
      route: "build" as const,
      value: createAgentBuildStructuredResponse(validateAgentBuildPlan({
        outputType: "download", title: "Download", description: "One file.",
        entryFile: "notes.md",
        files: [{ path: "notes.md", contentType: "text/markdown", purpose: "Markdown notes." }],
      }), [{ path: "notes.md", contentType: "text/markdown", purpose: "Markdown notes.", content: "# Notes" }]),
    },
  ];

  const initialBuildPlan = createAgentRoutePlan({
    route: "build",
    message: "Create a responsive website",
    availableToolIds: [],
    availableContextIds: [],
  });
  assert.deepEqual(initialBuildPlan.skillIds, []);
  assert.ok(!initialBuildPlan.allowedBlockTypes.includes("website"));
  const artifactSkill = getAgentSkillPackage("artifact-builder");
  assert.ok(artifactSkill);
  const activeBuildPlan = activateAgentSkillInRoutePlan(initialBuildPlan, artifactSkill);
  assert.ok(activeBuildPlan.skillIds.includes("artifact-builder"));
  assert.ok(activeBuildPlan.allowedBlockTypes.includes("website"));

  for (const item of cases) {
    const schema = createRouteResponseSchema(
      AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as Record<string, any>,
      item.route,
      activeBuildPlan.allowedBlockTypes,
    );
    const result = validateAgentResponse(normalized(item.value), schema);
    assert.equal(result.valid, true, result.errors.join("; "));
  }
});
