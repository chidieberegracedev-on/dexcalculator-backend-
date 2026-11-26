import test from "node:test";
import assert from "node:assert/strict";
import { buildSelfContainedPreviewHtml } from "../../src/server/agent-artifacts.js";

test("website preview inlines local stylesheet and JavaScript assets", () => {
  const html = buildSelfContainedPreviewHtml("index.html", [
    {
      path: "index.html",
      contentType: "text/html",
      content: '<!doctype html><html><head><link rel="stylesheet" href="./styles.css"></head><body><h1>Portfolio</h1><script defer src="script.js"></script></body></html>',
    },
    {
      path: "styles.css",
      contentType: "text/css",
      content: "body { color: #222; background: white; }",
    },
    {
      path: "script.js",
      contentType: "application/javascript",
      content: "window.portfolioPreviewReady = true;",
    },
  ]);

  assert.match(html, /<style>\s*body \{ color: #222; background: white; \}\s*<\/style>/);
  assert.match(html, /<script defer>window\.portfolioPreviewReady = true;<\/script>/);
  assert.doesNotMatch(html, /href=["']\.\/styles\.css["']/);
  assert.doesNotMatch(html, /src=["']script\.js["']/);
});

test("website preview embeds supported local SVG images and CSS assets", () => {
  const html = buildSelfContainedPreviewHtml("index.html", [
    {
      path: "index.html",
      contentType: "text/html",
      content: '<html><head><link rel="stylesheet" href="assets/site.css"></head><body><img src="assets/logo.svg"></body></html>',
    },
    {
      path: "assets/site.css",
      contentType: "text/css",
      content: "header { background-image: url(logo.svg); }",
    },
    {
      path: "assets/logo.svg",
      contentType: "image/svg+xml",
      content: '<svg xmlns="http://www.w3.org/2000/svg"><text>Logo</text></svg>',
    },
  ]);

  assert.match(html, /data:image\/svg\+xml;base64,/);
  assert.doesNotMatch(html, /url\(logo\.svg\)/);
  assert.doesNotMatch(html, /src=["']assets\/logo\.svg["']/);
});

test("website preview rejects missing entry HTML", () => {
  assert.throws(() => buildSelfContainedPreviewHtml("index.html", [
    { path: "styles.css", contentType: "text/css", content: "body{}" },
  ]), /ARTIFACT_ENTRY_HTML_REQUIRED/);
});
