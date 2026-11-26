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
