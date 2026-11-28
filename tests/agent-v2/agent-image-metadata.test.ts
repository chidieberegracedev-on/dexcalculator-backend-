import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { parseAgentImageDimensions } from "../../src/server/agent-image-metadata.js";
import { shouldSendOriginalAgentAttachmentToModel } from "../../src/server/agent-attachments.js";

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes[0] = 0x89;
  bytes.write("PNG", 1, "ascii");
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function jpeg(width: number, height: number, orientation = 1): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const payload = Buffer.alloc(32);
  payload.write("Exif\0\0", 0, "binary");
  payload.write("II", 6, "ascii");
  payload.writeUInt16LE(42, 8);
  payload.writeUInt32LE(8, 10);
  payload.writeUInt16LE(1, 14);
  payload.writeUInt16LE(0x0112, 16);
  payload.writeUInt16LE(3, 18);
  payload.writeUInt32LE(1, 20);
  payload.writeUInt16LE(orientation, 24);
  payload.writeUInt32LE(0, 28);
  const app1 = Buffer.alloc(4);
  app1[0] = 0xff; app1[1] = 0xe1; app1.writeUInt16BE(payload.length + 2, 2);
  const frame = Buffer.alloc(19);
  frame[0] = 0xff; frame[1] = 0xc0;
  frame.writeUInt16BE(17, 2);
  frame[4] = 8;
  frame.writeUInt16BE(height, 5);
  frame.writeUInt16BE(width, 7);
  frame[9] = 3;
  return Buffer.concat([soi, app1, payload, frame]);
}

function webp(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8X", 12, "ascii");
  bytes.writeUInt32LE(10, 16);
  bytes.writeUIntLE(width - 1, 24, 3);
  bytes.writeUIntLE(height - 1, 27, 3);
  return bytes;
}

test("PNG dimensions are read from the original file header", () => {
  assert.deepEqual(parseAgentImageDimensions(png(1600, 900), "image/png"), {
    width: 1600, height: 900, orientation: 1,
  });
});

test("JPEG dimensions honor EXIF orientation without cropping", () => {
  assert.deepEqual(parseAgentImageDimensions(jpeg(1600, 900, 6), "image/jpeg"), {
    width: 900, height: 1600, orientation: 6,
  });
});

test("WebP dimensions are read from the VP8X header", () => {
  assert.deepEqual(parseAgentImageDimensions(webp(1280, 720), "image/webp"), {
    width: 1280, height: 720, orientation: 1,
  });
});

test("unsupported and malformed images fail closed", () => {
  assert.throws(() => parseAgentImageDimensions(Buffer.from("not an image"), "image/png"), /IMAGE_FORMAT_INVALID/);
  assert.throws(() => parseAgentImageDimensions(Buffer.alloc(24), "image/gif"), /IMAGE_TYPE_NOT_SUPPORTED/);
});

test("ready images still send their original bytes to the conversation model", () => {
  assert.equal(shouldSendOriginalAgentAttachmentToModel({
    contentType: "image/jpeg", extractionStatus: "ready",
  }), true);
  assert.equal(shouldSendOriginalAgentAttachmentToModel({
    contentType: "application/pdf", extractionStatus: "ready",
  }), false);
  assert.equal(shouldSendOriginalAgentAttachmentToModel({
    contentType: "application/pdf", extractionStatus: "pending",
  }), true);
});
