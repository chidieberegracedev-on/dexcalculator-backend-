import test from "node:test";
import assert from "node:assert/strict";
import { isArtifactEditRequest, mergeRevisionPlan, type EditableArtifact } from "../../src/server/agent-artifact-edit.js";

test("edit requests are recognised without hijacking plain-text or question messages", () => {
  for (const yes of ["add a dark theme to it", "can you change the theme to black", "make the page shorter", "change the button colour to green", "fix the title in the pdf"]) {
    assert.equal(isArtifactEditRequest(yes), true, yes);
  }
  for (const no of ["give me that post again in a copy card", "what is a dark theme", "how do i host this", "whatsup", "write an email to my landlord", "explain the code"]) {
    assert.equal(isArtifactEditRequest(no), false, no);
  }
});

const site: EditableArtifact = {
  artifactId: "a1", title: "Bio Link", version: 1, outputType: "website", entryFile: "index.html",
  files: [
    { path: "index.html", contentType: "text/html", content: "<html></html>" },
    { path: "style.css", contentType: "text/css", content: "body{}" },
  ],
};

test("a revision keeps every existing file, rewrites the listed ones and copies the rest", () => {
  const planned = { outputType: "website" as const, title: "Different Title", description: "dark", entryFile: "index.html",
    files: [{ path: "style.css", contentType: "text/css", purpose: "dark theme" }] };
  const { plan, copyPaths } = mergeRevisionPlan(planned, site);
  assert.equal(plan.title, "Bio Link");
  assert.deepEqual(plan.files.map((f) => f.path), ["index.html", "style.css"]);
  assert.deepEqual(copyPaths, ["index.html"]);
});

test("new files are appended and an empty plan still rewrites the entry file", () => {
  const added = mergeRevisionPlan({ outputType: "website", title: "x", description: "d", entryFile: "index.html",
    files: [{ path: "dark.css", contentType: "text/css", purpose: "new" }] }, site);
  assert.deepEqual(added.plan.files.map((f) => f.path), ["index.html", "style.css", "dark.css"]);
  assert.deepEqual(added.copyPaths, ["style.css"]);
  const none = mergeRevisionPlan({ outputType: "website", title: "x", description: "d", entryFile: "index.html",
    files: [{ path: "index.html", contentType: "text/html", purpose: "p" }] }, { ...site, files: [site.files[0]!] });
  assert.deepEqual(none.copyPaths, []);
});

test("a PDF revision is always a single rewritten source file", () => {
  const pdf: EditableArtifact = { artifactId: "p1", title: "Guide", version: 2, outputType: "pdf", entryFile: "document.md",
    files: [{ path: "document.md", contentType: "text/markdown", content: "# Guide" }] };
  const { plan, copyPaths } = mergeRevisionPlan({ outputType: "pdf", title: "Guide", description: "d", entryFile: "guide.md",
    files: [{ path: "guide.md", contentType: "text/markdown", purpose: "x" }] }, pdf);
  assert.deepEqual(plan.files.map((f) => f.path), ["document.md"]);
  assert.deepEqual(copyPaths, []);
});

import { isExplicitArtifactEditIntent, splitArtifactReferences } from "../../src/server/agent-artifact-edit.js";

test("with a file attached, anything but a plain question counts as 'change this file'", () => {
  for (const yes of ["no it not yet updated", "make it black", "again", "update it please"]) assert.equal(isExplicitArtifactEditIntent(yes), true, yes);
  for (const no of ["what does this file do", "explain the code", "write a linkedin post about it"]) assert.equal(isExplicitArtifactEditIntent(no), false, no);
});

test("artifact ids are split from upload ids so they are no longer rejected as unavailable uploads", async () => {
  const artifact = "11111111-1111-4111-8111-111111111111";
  const upload = "22222222-2222-4222-8222-222222222222";
  const db: any = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ data: [{ id: artifact }], error: null }) }) }) }) }) };
  const result = await splitArtifactReferences(db, { userId: "u", ids: [artifact, upload, "not-a-uuid"] });
  assert.deepEqual(result.artifactIds, [artifact]);
  assert.deepEqual(result.otherIds, [upload, "not-a-uuid"]);
});

import { ARTIFACT_INTENT_SCHEMA, buildArtifactIntentInstructions, couldBeArtifactFollowUp, parseArtifactIntent } from "../../src/server/agent-artifact-edit.js";

test("the intent classifier contract is strict and parses safely", () => {
  assert.deepEqual(ARTIFACT_INTENT_SCHEMA.properties.intent.enum, ["edit", "new", "chat"]);
  assert.equal(parseArtifactIntent({ intent: "edit" }), "edit");
  assert.equal(parseArtifactIntent({ intent: "delete" }), null);
  assert.equal(parseArtifactIntent("edit"), null);
  assert.match(buildArtifactIntentInstructions({ title: "Bio Link", kind: "website" }), /Bio Link/);
});

test("greetings and empty text never trigger a classifier call", () => {
  assert.equal(couldBeArtifactFollowUp("whatsup"), false);
  assert.equal(couldBeArtifactFollowUp("ok"), false);
  assert.equal(couldBeArtifactFollowUp("no it is not yet updated"), true);
  assert.equal(couldBeArtifactFollowUp("x".repeat(500)), false);
});
