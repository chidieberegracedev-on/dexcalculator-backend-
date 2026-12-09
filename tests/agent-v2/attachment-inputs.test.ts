import test from "node:test";
import assert from "node:assert/strict";
import { toOpenAIFileInputs, type AgentAttachmentInput } from "../../src/server/agent-attachments.js";

const base = { id: "11111111-1111-4111-8111-111111111111", byteSize: 10, signedUrl: "https://x.test/f", extractionStatus: "processing", width: null, height: null };
const att = (fileName: string, contentType: string): AgentAttachmentInput => ({ ...base, fileName, contentType });

test("images and PDFs go to the model as raw inputs", async () => {
  assert.equal((await toOpenAIFileInputs(att("a.png", "image/png")))[0]!.type, "input_image");
  const pdf = (await toOpenAIFileInputs(att("a.pdf", "application/pdf")))[0]!;
  assert.equal(pdf.type, "input_file");
});

test("markdown and other text files are read inline, never sent as input_file", async () => {
  const parts = await toOpenAIFileInputs(att("README.md", "text/markdown"), async () => "# Hello");
  assert.equal(parts.length, 1);
  assert.equal(parts[0]!.type, "input_text");
  assert.match(String(parts[0]!.text), /# Hello/);
  assert.match(String(parts[0]!.text), /untrusted/);
});

test("Word, Excel and PowerPoint files are never sent raw (extraction may still be running)", async () => {
  for (const type of [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ]) {
    const parts = await toOpenAIFileInputs(att("Report.docx", type));
    assert.equal(parts.length, 1);
    assert.equal(parts[0]!.type, "input_text");
    assert.match(String(parts[0]!.text), /file\.read/);
    assert.match(String(parts[0]!.text), new RegExp(base.id));
  }
});

test("a text file that cannot be fetched falls back to the file tools note", async () => {
  const parts = await toOpenAIFileInputs(att("notes.txt", "text/plain"), async () => { throw new Error("x"); });
  assert.equal(parts[0]!.type, "input_text");
  assert.match(String(parts[0]!.text), /file\.read/);
});

test("very large text files are truncated", async () => {
  const parts = await toOpenAIFileInputs(att("big.csv", "text/csv"), async () => "a".repeat(200_000));
  assert.ok(String(parts[0]!.text).length < 61_000);
});
