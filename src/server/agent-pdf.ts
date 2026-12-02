// Dependency-free PDF writer for DexCalc guides. Renders Markdown to A4 pages with real text
// measurement, headings, lists, code, tables, dividers, page numbers and automatic pagination.
export interface PdfDocumentOptions {
  title: string;
  /** Safety cap. Documents longer than this are rejected instead of produced. */
  maxPages?: number;
}

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_X = 54;
const TOP_Y = 790;
const BOTTOM_Y = 66;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const DEFAULT_MAX_PAGES = 120;

// Helvetica and Helvetica-Bold advance widths (per 1000 units) for ASCII 32..126.
const HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const HELV_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

type FontKey = "F1" | "F2" | "F3";

const CHAR_MAP: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-", "\u2026": "...",
  "\u2022": "-", "\u00a0": " ", "\u2192": "->", "\u2190": "<-", "\u2713": "v", "\u2714": "v", "\u2715": "x",
  "\u20a6": "NGN ", "\u20ac": "EUR ", "\u00a3": "GBP ", "\u2264": "<=", "\u2265": ">=", "\u00d7": "x",
};

/** Keeps characters the built-in fonts can draw (ASCII and Latin-1) and maps common symbols. */
function plainText(value: string): string {
  let out = "";
  for (const char of value.normalize("NFC")) {
    if (CHAR_MAP[char] !== undefined) out += CHAR_MAP[char];
    else {
      const code = char.codePointAt(0) ?? 63;
      if (code >= 32 && code <= 126) out += char;
      else if (code >= 0xa1 && code <= 0xff) out += char;
      else if (code === 9) out += "  ";
      else out += code > 0xffff || code > 0x2000 ? "" : " ";
    }
  }
  return out.replace(/ {3,}/g, "  ");
}

function textWidth(text: string, font: FontKey, size: number): number {
  if (font === "F3") return text.length * 600 * size / 1000;
  const table = font === "F2" ? HELV_BOLD : HELV;
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    total += code >= 32 && code <= 126 ? table[code - 32]! : 556;
  }
  return total * size / 1000;
}

function escapePdf(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

interface Word { text: string; bold: boolean }

function inlineWords(raw: string): Word[] {
  const words: Word[] = [];
  const text = plainText(raw)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\((?:https?:[^)]+)\)/g, "$1")
    .replace(/(?<!\*)\*(?!\*)([^*]+)\*(?!\*)/g, "$1");
  const parts = text.split("**");
  parts.forEach((part, index) => {
    for (const word of part.split(/\s+/).filter(Boolean)) words.push({ text: word, bold: index % 2 === 1 });
  });
  return words;
}

function wrapWords(words: Word[], size: number, maxWidth: number, forceBold: boolean): Word[][] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  let width = 0;
  const space = textWidth(" ", "F1", size);
  for (const raw of words) {
    const word = forceBold ? { ...raw, bold: true } : raw;
    const w = textWidth(word.text, word.bold ? "F2" : "F1", size);
    if (line.length > 0 && width + space + w > maxWidth) {
      lines.push(line);
      line = [];
      width = 0;
    }
    width += (line.length > 0 ? space : 0) + w;
    line.push(word);
  }
  if (line.length) lines.push(line);
  return lines;
}

class Layout {
  readonly pages: string[][] = [];
  private y = TOP_Y;
  private ops: string[] = [];
  constructor(private readonly title: string, private readonly maxPages: number) {
    this.beginPage();
  }

  private beginPage(): void {
    if (this.pages.length >= this.maxPages) throw new Error("PDF_CONTENT_TOO_LONG");
    this.ops = [];
    this.pages.push(this.ops);
    this.y = TOP_Y;
    if (this.pages.length > 1) {
      this.ops.push(`BT /F1 8 Tf 0.55 0.55 0.58 rg ${MARGIN_X} 812 Td (${escapePdf(this.title)}) Tj ET`);
      this.ops.push(`q 0.85 G 0.5 w ${MARGIN_X} 802 m ${PAGE_W - MARGIN_X} 802 l S Q`);
      this.y = 780;
    }
  }

  ensure(height: number): void {
    if (this.y - height < BOTTOM_Y) this.beginPage();
  }

  space(height: number): void {
    this.y -= height;
    if (this.y < BOTTOM_Y) this.beginPage();
  }

  text(words: Word[], x: number, size: number, color: string, forceBold = false): void {
    let cursor = x;
    for (const word of words) {
      const font: FontKey = forceBold || word.bold ? "F2" : "F1";
      this.ops.push(`BT /${font} ${size} Tf ${color} ${cursor.toFixed(2)} ${this.y.toFixed(2)} Td (${escapePdf(word.text)}) Tj ET`);
      cursor += textWidth(word.text + " ", font, size);
    }
  }

  paragraph(raw: string, opts: { size: number; indent?: number; bold?: boolean; color?: string; leading?: number; marker?: string; keep?: number }): void {
    const indent = opts.indent ?? 0;
    const leading = opts.leading ?? opts.size * 1.5;
    const color = opts.color ?? "0.12 0.12 0.14 rg";
    const textX = MARGIN_X + indent + (opts.marker ? 16 : 0);
    const lines = wrapWords(inlineWords(raw), opts.size, CONTENT_W - indent - (opts.marker ? 16 : 0), opts.bold === true);
    if (lines.length === 0) return;
    this.ensure(leading * Math.min(lines.length, 2) + (opts.keep ?? 0));
    lines.forEach((line, index) => {
      this.ensure(leading);
      this.y -= leading;
      if (index === 0 && opts.marker) {
        const bullet = opts.marker === "\u2022" ? "\x95" : opts.marker;
        this.ops.push(`BT /F1 ${opts.size} Tf ${color} ${(MARGIN_X + indent).toFixed(2)} ${this.y.toFixed(2)} Td (${escapePdf(bullet)}) Tj ET`);
      }
      this.text(line, textX, opts.size, color, opts.bold === true);
    });
  }

  code(lines: string[]): void {
    const size = 8.6;
    const leading = 12;
    const maxChars = Math.floor((CONTENT_W - 20) / (0.6 * size));
    const expanded: string[] = [];
    for (const line of lines) {
      const text = plainText(line).replace(/\s+$/, "");
      if (text.length <= maxChars) expanded.push(text);
      else for (let i = 0; i < text.length; i += maxChars) expanded.push(text.slice(i, i + maxChars));
    }
    let index = 0;
    while (index < expanded.length) {
      this.ensure(leading * 3 + 8);
      const room = Math.max(1, Math.floor((this.y - BOTTOM_Y - 8) / leading));
      const chunk = expanded.slice(index, index + room);
      const boxH = chunk.length * leading + 10;
      this.ops.push(`q 0.95 0.95 0.96 rg ${MARGIN_X} ${(this.y - boxH).toFixed(2)} ${CONTENT_W} ${boxH.toFixed(2)} re f Q`);
      this.y -= 6;
      for (const line of chunk) {
        this.y -= leading;
        this.ops.push(`BT /F3 ${size} Tf 0.15 0.15 0.2 rg ${MARGIN_X + 10} ${this.y.toFixed(2)} Td (${escapePdf(line)}) Tj ET`);
      }
      this.y -= 4;
      index += chunk.length;
      if (index < expanded.length) this.beginPage();
    }
    this.space(8);
  }

  rule(): void {
    this.space(10);
    this.ops.push(`q 0.8 G 0.6 w ${MARGIN_X} ${this.y.toFixed(2)} m ${PAGE_W - MARGIN_X} ${this.y.toFixed(2)} l S Q`);
    this.space(10);
  }
}

/** Produces a valid multi-page A4 PDF using the standard Helvetica and Courier fonts. */
export function renderMarkdownToPdf(markdown: string, options: PdfDocumentOptions): Buffer {
  const title = plainText(options.title).trim().slice(0, 90) || "DexCalc Guide";
  const source = markdown.replace(/\r\n/g, "\n").split("\n");
  if (source.every((line) => !line.trim())) throw new Error("PDF_DOCUMENT_EMPTY");

  const doc = new Layout(title, options.maxPages ?? DEFAULT_MAX_PAGES);
  doc.paragraph(title, { size: 22, bold: true, leading: 28, color: "0.05 0.05 0.08 rg" });
  doc.space(4);
  doc.rule();

  let inCode = false;
  let codeLines: string[] = [];
  let skippedTitle = false;
  for (const rawLine of source) {
    const line = rawLine.replace(/\s+$/, "");
    if (line.trim().startsWith("```")) {
      if (inCode) { doc.code(codeLines); codeLines = []; }
      inCode = !inCode;
      continue;
    }
    if (inCode) { codeLines.push(rawLine); continue; }
    const trimmed = line.trim();
    if (!trimmed) { doc.space(5); continue; }

    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = heading[1]!.length;
      // The first H1 usually repeats the document title that is already printed above.
      if (level === 1 && !skippedTitle && plainText(heading[2]!).trim().toLowerCase() === title.toLowerCase()) {
        skippedTitle = true;
        continue;
      }
      doc.space(level === 1 ? 14 : 10);
      doc.paragraph(heading[2]!, { size: level === 1 ? 18 : level === 2 ? 14.5 : 12, bold: true, leading: level === 1 ? 24 : 19, color: "0.05 0.05 0.08 rg", keep: 30 });
      doc.space(2);
      continue;
    }
    if (/^([-*_])(\s*\1){2,}$/.test(trimmed)) { doc.rule(); continue; }
    if (trimmed.startsWith("|")) {
      if (/^\|[\s:|-]+\|?$/.test(trimmed)) continue;
      const cells = trimmed.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      doc.paragraph(cells.join("   |   "), { size: 9.5, leading: 14, indent: 4 });
      continue;
    }
    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      const level = Math.min(3, Math.floor(bullet[1]!.length / 2));
      doc.paragraph(bullet[2]!, { size: 10.5, leading: 15, indent: 8 + level * 16, marker: "\u2022" });
      continue;
    }
    const numbered = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      const level = Math.min(3, Math.floor(numbered[1]!.length / 2));
      doc.paragraph(numbered[3]!, { size: 10.5, leading: 15, indent: 8 + level * 16, marker: `${numbered[2]}.` });
      continue;
    }
    if (trimmed.startsWith(">")) {
      doc.paragraph(trimmed.replace(/^>\s?/, ""), { size: 10.5, indent: 14, color: "0.35 0.35 0.4 rg" });
      continue;
    }
    doc.paragraph(trimmed, { size: 10.5, leading: 16 });
  }
  if (inCode && codeLines.length) doc.code(codeLines);

  const pages = doc.pages;
  const total = pages.length;
  pages.forEach((ops, index) => {
    ops.push(`q 0.85 G 0.5 w ${MARGIN_X} 52 m ${PAGE_W - MARGIN_X} 52 l S Q`);
    ops.push(`BT /F1 8 Tf 0.5 0.5 0.55 rg ${MARGIN_X} 38 Td (DexCalc) Tj ET`);
    const label = `Page ${index + 1} of ${total}`;
    ops.push(`BT /F1 8 Tf 0.5 0.5 0.55 rg ${(PAGE_W - MARGIN_X - textWidth(label, "F1", 8)).toFixed(2)} 38 Td (${label}) Tj ET`);
  });

  // Object layout: 1 catalog, 2 pages, 3-5 fonts, then a (page, content) pair per page.
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const kids = pages.map((_, index) => `${6 + index * 2} 0 R`).join(" ");
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${total} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  objects[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>";
  pages.forEach((ops, index) => {
    const pageObj = 6 + index * 2;
    const stream = ops.join("\n");
    objects[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${pageObj + 1} 0 R >>`;
    objects[pageObj + 1] = `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`;
  });

  let output = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = Buffer.byteLength(output, "latin1");
    output += `${index} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, "latin1");
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let index = 1; index < objects.length; index += 1) {
    output += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(output, "latin1");
}
