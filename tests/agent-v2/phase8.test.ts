import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAndroidRendererResponse, ANDROID_RENDERER_CONTRACT_VERSION } from "../../src/server/agent-android-renderer-adapter.js";

test("Android renderer adapter canonicalizes alias families and calculator/action payloads", () => {
  const response = normalizeAndroidRendererResponse({
    version: "1.0",
    summaryText: "Summary",
    blocks: [
      { id: "p1", type: "p", markdown: "Hello" },
      { id: "c1", type: "calc", calculator: {
        calculatorId: "COMPOUND", calculatorTitle: "Compound Growth", description: "Try values",
        currencyCode: "NGN",
        inputs: [{ id: "principal", label: "Principal", control: "slider", value: 300, min: 0, max: 1000, step: 50 }],
        fixedInputs: [{ key: "compoundingFrequency", value: "12" }],
        result: { id: "futureValue", label: "Future value", unit: null, valuePrefix: "₦", valueSuffix: null, precision: 0 },
      } },
      { id: "a1", type: "action_buttons", actions: [{ id: "open", label: "Open plan", kind: "open_plan", targetId: "7", prompt: null, isPrimary: true }] },
      { id: "i1", type: "images", imageGallery: { images: [{ id: "im1", url: "https://example.com/image.png", caption: null }] } },
    ],
  });
  const blocks = response.blocks as Array<Record<string, unknown>>;
  assert.equal(response.schemaVersion, "1.0");
  assert.equal(blocks[0]?.type, "paragraph");
  assert.equal(blocks[0]?.text, "Hello");
  assert.equal(blocks[1]?.type, "interactive_calculator");
  assert.equal((blocks[1]?.interactiveCalculator as Record<string, unknown>).calculatorId, "COMPOUND");
  assert.equal(((blocks[1]?.interactiveCalculator as Record<string, unknown>).inputs as Array<Record<string, unknown>>)[0]?.key, "principal");
  assert.equal((blocks[2]?.actions as Array<Record<string, unknown>>)[0]?.actionType, "open_plan");
  assert.equal(((blocks[3]?.images as Record<string, unknown>).images as Array<Record<string, unknown>>).length, 1);
  assert.equal(ANDROID_RENDERER_CONTRACT_VERSION, "dexcalc.android.renderer.v1");
});

test("Android renderer adapter creates nested website/download/bundle payloads", () => {
  const response = normalizeAndroidRendererResponse({
    summaryText: "",
    blocks: [
      { id: "w", type: "website", title: "Preview", description: "Local preview", html: "<h1>Hi</h1>", entryFile: "index.html", files: [] },
      { id: "d", type: "download", name: "report.csv", format: "csv", sourceFormat: "csv", mime: "text/csv", size: "10", content: "a,b", url: null },
      { id: "b", type: "bundle", name: "Site", entry: "index.html", files: [{ path: "index.html", mime: "text/html", size: 10, content: "<h1>Site</h1>" }] },
    ],
  });
  const blocks = response.blocks as Array<Record<string, unknown>>;
  assert.equal((blocks[0]?.website as Record<string, unknown>).html, "<h1>Hi</h1>");
  assert.equal((blocks[1]?.download as Record<string, unknown>).fileName, "report.csv");
  assert.equal((blocks[1]?.download as Record<string, unknown>).format, "csv");
  assert.equal((blocks[2]?.bundle as Record<string, unknown>).projectName, "Site");
});


test("Android renderer adapter normalizes options, image gallery and connector cards to native DTOs", () => {
  const response = normalizeAndroidRendererResponse({
    summaryText: "",
    blocks: [
      { id: "o1", type: "options", options: {
        question: "Choose a plan", select: "single", choices: ["Starter", "Growth"], submitLabel: "Continue",
      } },
      { id: "im1", type: "images", imageGallery: {
        query: "Uploaded receipts", isSample: false,
        images: [{ id: "receipt_1", url: "https://example.com/receipt.png", caption: "Receipt" }],
      } },
      { id: "cn1", type: "connector", connector: {
        connectorId: "calendar", providerName: "Calendar", status: "connected",
        title: "Calendar", summary: "Open your DexCalc calendar", route: "calendar",
        fields: {}, actionLabel: "Open",
      } },
      { id: "cn2", type: "connector", connector: {
        connectorId: "external_x", providerName: "External X", status: "available",
        title: "External X", summary: "Not supported in app", route: "external/x",
        fields: {}, actionLabel: "Connect",
      } },
    ],
  });
  const blocks = response.blocks as Array<Record<string, unknown>>;
  const choices = (blocks[0]?.options as Record<string, unknown>).choices as Array<Record<string, unknown>>;
  assert.deepEqual(choices.map((item) => item.text), ["Starter", "Growth"]);
  assert.equal(choices[0]?.id, "option_1");
  const gallery = blocks[1]?.images as Record<string, unknown>;
  assert.equal(gallery.query, "Uploaded receipts");
  assert.equal((gallery.images as unknown[]).length, 1);
  const localConnector = (blocks[2]?.connector as Record<string, unknown>).options as Array<Record<string, unknown>>;
  const externalConnector = (blocks[3]?.connector as Record<string, unknown>).options as Array<Record<string, unknown>>;
  assert.equal(localConnector[0]?.isSupportedInApp, true);
  assert.equal(localConnector[0]?.isConnected, true);
  assert.equal(externalConnector[0]?.isSupportedInApp, false);
});


test("Android renderer adapter preserves citation sources and maps publisher/domain metadata", () => {
  const response = normalizeAndroidRendererResponse({
    summaryText: "",
    blocks: [{
      id: "cit1",
      type: "citation",
      citation: {
        text: "Verified source notes",
        sources: [
          { id: "src1", title: "Official Source", url: "https://example.com", domain: "example.com", publisher: null },
          { id: "src2", title: "Local Reference", url: null, domain: null, publisher: "DexCalc" },
        ],
      },
    }],
  });
  const block = (response.blocks as Array<Record<string, unknown>>)[0];
  const citation = block?.citation as Record<string, unknown>;
  const sources = citation.sources as Array<Record<string, unknown>>;
  assert.equal(sources[0]?.publisher, "example.com");
  assert.equal(sources[0]?.url, "https://example.com");
  assert.equal(sources[1]?.publisher, "DexCalc");
  assert.equal(sources[1]?.url, null);
});
