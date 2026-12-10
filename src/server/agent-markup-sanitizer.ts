/**
 * Allow-list sanitizers for model-written SVG illustrations and HTML/CSS cards.
 * Anything not explicitly allowed is dropped. The phone additionally renders them in a WebView with
 * JavaScript disabled and a strict Content-Security-Policy, so this is the first of two layers.
 */

export const MAX_SVG_CHARS = 60_000;
export const MAX_HTML_CHARS = 40_000;
export const MAX_CSS_CHARS = 20_000;
const MAX_ELEMENTS = 900;

const SVG_TAGS = new Set(["svg", "g", "defs", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "text", "tspan",
  "lineargradient", "radialgradient", "stop", "clippath", "mask", "marker", "pattern", "symbol", "use", "title", "desc", "style"]);
const SVG_ATTRS = new Set(["id", "class", "viewbox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points",
  "transform", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity",
  "fill-opacity", "opacity", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing", "offset",
  "stop-color", "stop-opacity", "gradientunits", "gradienttransform", "patternunits", "patterntransform", "clip-path", "mask", "marker-start",
  "marker-mid", "marker-end", "markerwidth", "markerheight", "refx", "refy", "orient", "preserveaspectratio", "xmlns", "style", "role", "aria-label",
  "aria-hidden", "dx", "dy", "rotate", "textlength", "fill-rule", "clip-rule", "href", "xlink:href", "xml:space", "clippathunits", "maskunits",
  "markerunits", "spreadmethod", "fx", "fy", "vector-effect", "paint-order"]);

const HTML_TAGS = new Set(["div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "strong", "b", "em", "i", "u", "small", "br", "hr",
  "button", "a", "img", "section", "article", "header", "footer", "nav", "main", "aside", "label", "input", "table", "thead", "tbody", "tr", "th", "td",
  "figure", "figcaption", "blockquote", "code", "pre", "details", "summary", "progress", "meter", "sup", "sub", "mark", "time", "dl", "dt", "dd"]);
const HTML_VOID = new Set(["br", "hr", "img", "input"]);
const HTML_ATTRS = new Set(["class", "id", "style", "title", "role", "alt", "src", "href", "type", "disabled", "checked", "value", "placeholder", "min",
  "max", "step", "colspan", "rowspan", "width", "height", "open", "readonly", "for", "datetime", "lang", "dir"]);
const INPUT_TYPES = new Set(["text", "checkbox", "radio", "range", "number", "email", "password", "search", "button"]);
const BUTTON_TYPES = new Set(["button"]);

const DROP_WITH_CONTENT = new Set(["script", "foreignobject", "iframe", "object", "embed", "applet", "template", "noscript", "audio", "video",
  "canvas", "form", "textarea", "select", "option", "frame", "frameset", "meta", "link", "base", "head", "title_html"]);

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff) || 0x20))
    .replace(/&#(\d+);?/g, (_m, dec: string) => String.fromCodePoint(Math.min(parseInt(dec, 10), 0x10ffff) || 0x20))
    .replace(/&(colon|tab|newline|lpar|rpar);?/gi, (_m, name: string) => ({ colon: ":", tab: " ", newline: " ", lpar: "(", rpar: ")" } as Record<string, string>)[name.toLowerCase()] ?? " ");
}

const escapeAttr = (value: string): string => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeText = (value: string): string => value.replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Reduces a URL-ish value to a comparable form: entities decoded, whitespace and control characters removed. */
function comparableUrl(value: string): string {
  return decodeEntities(value).replace(/[\u0000-\u0020\u007f-\u009f]+/g, "").toLowerCase();
}

export function sanitizeCss(css: string, maxChars = MAX_CSS_CHARS): string {
  let out = decodeEntities(css).slice(0, maxChars * 2)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/@(import|charset|namespace)[^;{]*;?/gi, " ")
    .replace(/@(font-face|page|property|counter-style)\s*\{[^}]*\}/gi, " ")
    .replace(/url\s*\(\s*(?!['"]?#)[^)]*\)/gi, "none")
    .replace(/expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:|<\/?style|<script/gi, " ");
  out = out.replace(/\bimage-set\s*\([^)]*\)/gi, "none").replace(/\bsrc\s*:[^;}]*[;}]?/gi, " ");
  return out.trim().slice(0, maxChars);
}

interface SanitizeOptions {
  allowedTags: ReadonlySet<string>;
  allowedAttrs: ReadonlySet<string>;
  voidTags: ReadonlySet<string>;
  maxChars: number;
  caseSensitiveTags: boolean;
  checkAttr: (tag: string, name: string, value: string) => string | null;
}

function sanitizeMarkup(input: string, options: SanitizeOptions): string {
  const source = input.slice(0, options.maxChars);
  let out = "";
  let last = 0;
  let elements = 0;
  const skip: string[] = [];
  const open: string[] = [];
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(source); match; match = TOKEN.exec(source)) {
    const text = source.slice(last, match.index);
    last = match.index + match[0].length;
    if (skip.length === 0 && text) out += escapeText(text);
    const name = match[2];
    if (!name) continue; // comment, CDATA, doctype or processing instruction
    const lower = name.toLowerCase();
    const closing = match[1] === "/";
    const selfClosing = match[4] === "/" || options.voidTags.has(lower);

    if (skip.length > 0) {
      if (closing && lower === skip[skip.length - 1]) skip.pop();
      else if (!closing && !selfClosing && DROP_WITH_CONTENT.has(lower) && lower === skip[skip.length - 1]) skip.push(lower);
      continue;
    }
    if (DROP_WITH_CONTENT.has(lower)) {
      if (!closing && !selfClosing) skip.push(lower);
      continue;
    }
    if (!options.allowedTags.has(lower)) continue; // unwrap unknown tags, keep their text
    if (closing) {
      const index = open.lastIndexOf(lower);
      if (index === -1) continue;
      while (open.length > index + 1) out += `</${open.pop()}>`;
      open.pop();
      out += `</${lower}>`;
      continue;
    }
    elements += 1;
    if (elements > MAX_ELEMENTS) break;
    const rawAttrs = match[3] ?? "";
    let attrs = "";
    for (let a = ATTR.exec(rawAttrs); a; a = ATTR.exec(rawAttrs)) {
      const attrName = (a[1] ?? "").toLowerCase();
      const attrValue = a[2] ?? a[3] ?? a[4] ?? "";
      if (!attrName || attrName.startsWith("on") || !options.allowedAttrs.has(attrName)) continue;
      const cleaned = options.checkAttr(lower, attrName, attrValue);
      if (cleaned === null) continue;
      attrs += cleaned === "" && (attrName === "disabled" || attrName === "checked" || attrName === "open" || attrName === "readonly")
        ? ` ${attrName}` : ` ${attrName}="${escapeAttr(cleaned)}"`;
    }
    ATTR.lastIndex = 0;
    out += `<${lower}${attrs}${selfClosing ? " /" : ""}>`;
    if (!selfClosing) open.push(lower);
  }
  if (skip.length === 0) out += escapeText(source.slice(last));
  while (open.length > 0) out += `</${open.pop()}>`;
  return out;
}

function checkSvgAttr(_tag: string, name: string, value: string): string | null {
  if (name === "style") return sanitizeCss(value, 2000);
  if (name === "href" || name === "xlink:href") return comparableUrl(value).startsWith("#") ? value.trim() : null;
  const compact = comparableUrl(value);
  if (/javascript:|data:|vbscript:|<script/.test(compact)) return null;
  if (/url\(/.test(compact) && !/^url\(['"]?#[\w:.-]+['"]?\)$/.test(compact)) return null;
  return value.slice(0, 2000);
}

/** Returns a safe, self-contained SVG string, or null when the input is not a usable SVG. */
export function sanitizeSvg(input: string): string | null {
  const trimmed = (input ?? "").trim();
  if (!/^(<\?xml[^>]*\?>\s*)?(<!doctype[^>]*>\s*)?<svg[\s>]/i.test(trimmed) || trimmed.length > MAX_SVG_CHARS) return null;
  let clean = sanitizeMarkup(trimmed, {
    allowedTags: SVG_TAGS, allowedAttrs: SVG_ATTRS, voidTags: new Set(), maxChars: MAX_SVG_CHARS, caseSensitiveTags: false, checkAttr: checkSvgAttr,
  });
  // <style> content is plain text between tags; run it through the CSS sanitizer.
  clean = clean.replace(/<style([^>]*)>([\s\S]*?)<\/style>/g, (_m, attrs: string, css: string) => `<style${attrs}>${sanitizeCss(css.replace(/&lt;/g, "<").replace(/&gt;/g, ">"), 8000)}</style>`);
  if (!/^<svg[\s>]/.test(clean) || !/<\/svg>\s*$/.test(clean)) return null;
  const rootEnd = clean.indexOf(">");
  let root = clean.slice(0, rootEnd);
  if (!/\sxmlns=/.test(root)) root += " xmlns=\"http://www.w3.org/2000/svg\"";
  if (!/\sviewbox=/.test(root)) {
    const w = /\swidth="(\d+(?:\.\d+)?)(?:px)?"/.exec(root)?.[1];
    const h = /\sheight="(\d+(?:\.\d+)?)(?:px)?"/.exec(root)?.[1];
    if (!w || !h) return null;
    root += ` viewbox="0 0 ${w} ${h}"`;
  }
  // Responsive: the phone controls the size.
  root = root.replace(/\s(width|height)="[^"]*"/g, "");
  return `${root}${clean.slice(rootEnd)}`.replace(/viewbox=/, "viewBox=");
}

function checkHtmlAttr(tag: string, name: string, value: string): string | null {
  const compact = comparableUrl(value);
  if (name === "style") return sanitizeCss(value, 2000);
  if (name === "href") return tag === "a" ? "#" : null; // cards are static previews; links never navigate
  if (name === "src") {
    if (tag !== "img") return null;
    if (/^https:\/\/[^\s]+$/.test(compact) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/.test(compact)) return value.trim().slice(0, 2000);
    return null;
  }
  if (name === "type") {
    if (tag === "input") return INPUT_TYPES.has(compact) ? compact : "text";
    if (tag === "button") return BUTTON_TYPES.has(compact) ? compact : "button";
    return null;
  }
  if (/javascript:|vbscript:|data:text|<script|expression\(/.test(compact)) return null;
  if (name === "disabled" || name === "checked" || name === "open" || name === "readonly") return "";
  return value.slice(0, 1000);
}

/** Returns safe card HTML plus safe CSS, or null when nothing usable is left. */
export function sanitizeHtmlCard(html: string, css?: string | null): { html: string; css: string } | null {
  if (typeof html !== "string" || !html.trim() || html.length > MAX_HTML_CHARS) return null;
  const withoutDocument = html.replace(/<!doctype[^>]*>/gi, " ").replace(/<\/?(html|body)[^>]*>/gi, " ");
  // Pull <style> blocks out so their CSS goes through the CSS sanitizer instead of being dropped.
  const embeddedCss: string[] = [];
  const body = withoutDocument.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, text: string) => { embeddedCss.push(text); return " "; });
  const clean = sanitizeMarkup(body, {
    allowedTags: HTML_TAGS, allowedAttrs: HTML_ATTRS, voidTags: HTML_VOID, maxChars: MAX_HTML_CHARS, caseSensitiveTags: false, checkAttr: checkHtmlAttr,
  }).trim();
  const textOnly = clean.replace(/<[^>]+>/g, "").trim();
  if (!clean || (!textOnly && !/<(img|input|hr|progress|meter)\b/.test(clean))) return null;
  const safeCss = sanitizeCss([css ?? "", ...embeddedCss].join("\n"), MAX_CSS_CHARS);
  return { html: clean, css: safeCss };
}
