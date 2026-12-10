import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeCss, sanitizeHtmlCard, sanitizeSvg } from "../../src/server/agent-markup-sanitizer.js";

const GOOD_SVG = '<svg viewBox="0 0 200 100" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"><stop offset="0" stop-color="#0a0"/><stop offset="1" stop-color="#0f0"/></linearGradient></defs><rect x="10" y="10" width="80" height="40" rx="6" fill="url(#g)"/><circle cx="150" cy="50" r="30" fill="currentColor" stroke="var(--accent)" stroke-width="3"/><text x="20" y="80" font-size="14">Profit = Revenue − Cost</text></svg>';

test("a clean illustration survives intact and becomes responsive", () => {
  const svg = sanitizeSvg(GOOD_SVG)!;
  assert.ok(svg.startsWith("<svg"));
  for (const part of ["viewBox=\"0 0 200 100\"", "<linearGradient", "<rect", "fill=\"url(#g)\"", "<circle", "Profit = Revenue"]) {
    assert.ok(svg.toLowerCase().includes(part.toLowerCase()), part);
  }
  assert.ok(!/\swidth="/.test(svg.slice(0, svg.indexOf(">"))));
});

test("scripts, handlers, external references and foreignObject never survive in SVG", () => {
  const attacks = [
    '<svg viewBox="0 0 10 10"><script>alert(1)</script><circle r="3"/></svg>',
    '<svg viewBox="0 0 10 10" onload="alert(1)"><circle r="3" onclick="x()"/></svg>',
    '<svg viewBox="0 0 10 10"><a href="javascript:alert(1)"><circle r="3"/></a></svg>',
    '<svg viewBox="0 0 10 10"><use href="https://evil.example/x.svg#a"/></svg>',
    '<svg viewBox="0 0 10 10"><use xlink:href="data:image/svg+xml;base64,AAAA"/></svg>',
    '<svg viewBox="0 0 10 10"><foreignObject><iframe src="https://evil.example"></iframe></foreignObject></svg>',
    '<svg viewBox="0 0 10 10"><image href="https://evil.example/t.png" width="5" height="5"/></svg>',
    '<svg viewBox="0 0 10 10"><rect style="fill:url(https://evil.example/x)" width="5" height="5"/></svg>',
    '<svg viewBox="0 0 10 10"><style>@import url(https://evil.example/x.css); rect{fill:red}</style><rect width="5" height="5"/></svg>',
    '<svg viewBox="0 0 10 10"><rect fill="url(&#104;ttps://evil.example/x)" width="5" height="5"/></svg>',
    '<svg viewBox="0 0 10 10"><set attributeName="href" to="javascript:alert(1)"/><animate attributeName="x"/></svg>',
  ];
  for (const attack of attacks) {
    const out = sanitizeSvg(attack);
    const text = (out ?? "").toLowerCase();
    for (const bad of ["<script", "onload", "onclick", "javascript:", "evil.example", "foreignobject", "<iframe", "<image", "data:image", "<set", "<animate", "@import"]) {
      assert.ok(!text.includes(bad), `${bad} survived in: ${attack}`);
    }
  }
});

test("non-SVG input and oversized input are rejected", () => {
  assert.equal(sanitizeSvg("<div>hi</div>"), null);
  assert.equal(sanitizeSvg(""), null);
  assert.equal(sanitizeSvg("<svg><rect/></svg>"), null); // no viewBox or size to scale from
  assert.equal(sanitizeSvg(`<svg viewBox="0 0 1 1">${"<g/>".repeat(30_000)}</svg>`), null);
});

test("a UI card keeps layout, text and styling", () => {
  const out = sanitizeHtmlCard(
    '<div class="card"><h2>Pro plan</h2><p>Everything you need</p><button class="cta" disabled>Upgrade</button><ul><li>Reports</li></ul></div>',
    ".card{background:var(--card);border-radius:16px;padding:16px}.cta{background:var(--accent);color:#fff}",
  )!;
  assert.match(out.html, /<h2>Pro plan<\/h2>/);
  assert.match(out.html, /<button class="cta" disabled>Upgrade<\/button>/);
  assert.match(out.css, /border-radius:16px/);
});

test("scripts, handlers, remote loads, forms and javascript URLs never survive in a card", () => {
  const attacks = [
    '<div onclick="steal()">x</div><script>alert(1)</script>',
    '<img src="x" onerror="alert(1)"><p>hi</p>',
    '<a href="javascript:alert(1)">tap</a>',
    '<a href="&#106;avascript:alert(1)">tap</a>',
    '<a href="jav&#x09;ascript:alert(1)">tap</a>',
    '<iframe src="https://evil.example"></iframe><p>ok</p>',
    '<form action="https://evil.example"><input name="pw" type="password"></form><p>ok</p>',
    '<img src="http://evil.example/a.png"><p>ok</p>',
    '<p style="background:url(https://evil.example/t.gif)">ok</p>',
    '<p style="width:expression(alert(1))">ok</p>',
    '<object data="x"></object><embed src="x"><p>ok</p>',
    '<svg onload="alert(1)"><circle r="3"/></svg><p>ok</p>',
    '<style>@import "https://evil.example/x.css";</style><p>ok</p>',
    '<meta http-equiv="refresh" content="0;url=https://evil.example"><p>ok</p>',
  ];
  for (const attack of attacks) {
    const out = sanitizeHtmlCard(attack);
    const all = `${out?.html ?? ""} ${out?.css ?? ""}`.toLowerCase();
    for (const bad of ["<script", "onclick", "onerror", "onload", "javascript:", "evil.example", "<iframe", "<form", "<object", "<embed", "<meta", "@import", "expression(", "<svg"]) {
      assert.ok(!all.includes(bad), `${bad} survived in: ${attack}`);
    }
  }
});

test("links become inert, images must be https or inline data", () => {
  const out = sanitizeHtmlCard('<a href="https://example.com">Open</a><img src="https://img.example.com/a.png" alt="a"><img src="data:image/png;base64,iVBOR=" alt="b">')!;
  assert.match(out.html, /<a href="#">Open<\/a>/);
  assert.match(out.html, /src="https:\/\/img\.example\.com\/a\.png"/);
  assert.match(out.html, /src="data:image\/png;base64,iVBOR="/);
});

test("empty or unusable cards are rejected and CSS is stripped of remote loads", () => {
  assert.equal(sanitizeHtmlCard("<script>1</script>"), null);
  assert.equal(sanitizeHtmlCard("   "), null);
  const css = sanitizeCss("@import url(x.css); .a{background:url(https://e.example/x.png);color:red} @font-face{src:url(x)} .b{background:url(#grad)}");
  assert.ok(!/e\.example|@import|@font-face/.test(css));
  assert.match(css, /color:red/);
  assert.match(css, /url\(#grad\)/);
});
