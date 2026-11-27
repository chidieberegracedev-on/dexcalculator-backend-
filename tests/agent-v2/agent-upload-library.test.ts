import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanLibraryFilename,
  hashUploadBytes,
  isAllowedLibraryMime,
  normalizeUploadHash,
} from "../../src/server/agent-uploads.js";

test("library MIME allowlist accepts supported photo and document types", () => {
  for (const mime of [
    "image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain",
    "text/markdown", "text/csv", "application/rtf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ]) assert.equal(isAllowedLibraryMime(mime), true, mime);
});

test("library MIME allowlist rejects unsafe or unsupported types", () => {
  for (const mime of ["image/svg+xml", "text/html", "application/javascript", "application/x-msdownload", "application/zip", "application/octet-stream"])
    assert.equal(isAllowedLibraryMime(mime), false, mime);
});

test("SHA-256 normalizer accepts only a full hex digest and normalizes case", () => {
  assert.equal(normalizeUploadHash("A".repeat(64)), "a".repeat(64));
  assert.equal(normalizeUploadHash("a".repeat(63)), null);
  assert.equal(normalizeUploadHash("g".repeat(64)), null);
  assert.equal(normalizeUploadHash(null), null);
});

test("server-side content hash is deterministic SHA-256", () => {
  assert.equal(hashUploadBytes(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("library file names cannot escape the user's storage folder", () => {
  const value = cleanLibraryFilename("../../receipts/May.pdf");
  assert.equal(value.includes("/"), false);
  assert.equal(value.includes("\\"), false);
  assert.ok(value.endsWith("May.pdf"));
  assert.equal(cleanLibraryFilename(""), "upload");
  assert.ok(cleanLibraryFilename("a".repeat(300)).length <= 180);
});


test("legacy attachmentIds can resolve a Library uploadId without confusing it with a thread attachment ID", async () => {
  const legacyAttachmentId = "11111111-1111-4111-8111-111111111111";
  const libraryUploadId = "22222222-2222-4222-8222-222222222222";
  const unknownId = "33333333-3333-4333-8333-333333333333";
  const scopes: Array<{ table: string; column: string; value: unknown }> = [];

  const db = {
    from(table: string) {
      const result = table === "agent_attachments"
        ? { data: [{ id: legacyAttachmentId }], error: null }
        : { data: [{ id: libraryUploadId }], error: null };
      const query = {
        select() { return this; },
        eq(column: string, value: unknown) {
          scopes.push({ table, column, value });
          return this;
        },
        in() { return this; },
        is() { return this; },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
  };

  const { resolveAttachmentReferences } = await import("../../src/server/agent-uploads.js");
  const resolved = await resolveAttachmentReferences(db as never, {
    userId: "44444444-4444-4444-8444-444444444444",
    threadId: "55555555-5555-4555-8555-555555555555",
    ids: [legacyAttachmentId, libraryUploadId, unknownId],
  });

  assert.deepEqual(resolved, {
    attachmentIds: [legacyAttachmentId, unknownId],
    uploadIds: [libraryUploadId],
  });
  assert.ok(scopes.some((scope) =>
    scope.table === "agent_attachments" && scope.column === "thread_id"
      && scope.value === "55555555-5555-4555-8555-555555555555"));
  assert.ok(scopes.some((scope) =>
    scope.table === "uploads" && scope.column === "user_id"
      && scope.value === "44444444-4444-4444-8444-444444444444"));
});
