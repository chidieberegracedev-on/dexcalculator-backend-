export interface PdfDocumentOptions {
  title: string;
}

function plainText(value: string): string {
  return value.replace(/₦/g, "NGN ")
    .replace(/€/g, "EUR ")
    .replace(/£/g, "GBP ")
    .replace(/[^\x20-\x7e]/g, " ");
}

function escapePdf(value: string): string {
  return plainText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrap(value: string, max: number): string[] {
  const words = plainText(value).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const result: string[] = [];
  let current = "";
  for (const word of words) {
    if (current.length === 0) current = word;
    else if ((current + " " + word).length <= max) current += " " + word;
    else {
      result.push(current);
      current = word;
    }
  }
  if (current) result.push(current);
  return result;
}

interface PdfLine {
  text: string;
  size: number;
  bold: boolean;
}

function parseLines(markdown: string): PdfLine[] {
  const lines: PdfLine[] = [];
  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const value = raw.trim();
    if (!value) {
      lines.push({ text: "", size: 9, bold: false });
      continue;
    }
    if (value.startsWith("```")) continue;
    const heading = /^#{1,3}\s+/.test(value);
    const bullet = /^[-*+]\s+/.test(value);
    const numbered = /^\d+[.)]\s+/.test(value);
    let text = value.replace(/^#{1,3}\s+/, "");
    text = text.replace(/^[-*+]\s+/, "- ").replace(/^\d+[.)]\s+/, "- ");
    text = text.replace(/\*\*/g, "").replace(/\*/g, "");
    const size = heading ? (value.startsWith("# ") ? 16 : 12) : 10;
    const wrapped = wrap(text, size > 12 ? 60 : 91);
    for (const part of wrapped) {
      lines.push({ text: part, size, bold: heading || (numbered && false) });
    }
  }
  return lines;
}

function paginateLines(lines: PdfLine[]): PdfLine[][] {
  const pages: PdfLine[][] = [];
  let page: PdfLine[] = [];
  let y = 766;
  const bottomMargin = 82;

  for (const line of lines) {
    const height = line.text.length === 0 ? 8 : 15;
    if (page.length > 0 && y - height < bottomMargin) {
      pages.push(page);
      page = [];
      y = 766;
    }
    page.push(line);
    y -= height;
  }
  if (page.length > 0) pages.push(page);
  return pages.length > 0 ? pages : [[]];
}

function makePage(title: string, lines: PdfLine[], number: number, totalPages: number): string {
  const commands: string[] = [];
  commands.push("BT /F2 17 Tf 52 805 Td (" + escapePdf(title) + ") Tj ET");
  commands.push("q 0.8 G 0.6 w 52 790 m 543 790 l S Q");
  let y = 766;
  for (const line of lines) {
    y -= line.text.length === 0 ? 8 : 15;
    if (!line.text) continue;
    const font = line.bold ? "F2" : "F1";
    commands.push("BT /" + font + " " + line.size + " Tf 52 " + y + " Td (" + escapePdf(line.text) + ") Tj ET");
  }
  commands.push("q 0.8 G 0.5 w 52 52 m 543 52 l S Q");
  commands.push("BT /F1 8 Tf 52 35 Td (DexCalc Guide) Tj ET");
  commands.push("BT /F1 8 Tf 500 35 Td (" + number + " / " + totalPages + ") Tj ET");
  return commands.join("\n");
}

/** Produces a valid, dynamically paginated A4 PDF with standard PDF fonts. */
export function renderMarkdownToPdf(markdown: string, options: PdfDocumentOptions): Buffer {
  const title = plainText(options.title).slice(0, 80) || "DexCalc Guide";
  const lines = parseLines(markdown);
  if (lines.every((line) => !line.text)) throw new Error("PDF_DOCUMENT_EMPTY");

  const pages = paginateLines(lines);
  const pageCount = pages.length;
  const objects: string[] = new Array(3 + pageCount * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const pageObjectIds = pages.map((_, index) => 3 + index * 2);
  objects[2] = "<< /Type /Pages /Kids [" + pageObjectIds.map((id) => id + " 0 R").join(" ") + "] /Count " + pageCount + " >>";

  for (let index = 0; index < pageCount; index += 1) {
    const pageObject = 3 + index * 2;
    const streamObject = pageObject + 1;
    const stream = makePage(title, pages[index]!, index + 1, pageCount);
    objects[pageObject] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 " + (3 + pageCount * 2) + " 0 R /F2 " + (4 + pageCount * 2) + " 0 R >> >> /Contents " + streamObject + " 0 R >>";
    objects[streamObject] = "<< /Length " + Buffer.byteLength(stream, "ascii") + " >>\nstream\n" + stream + "\nendstream";
  }
  objects[3 + pageCount * 2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4 + pageCount * 2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  let output = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = Buffer.byteLength(output, "ascii");
    output += index + " 0 obj\n" + objects[index] + "\nendobj\n";
  }
  const xrefOffset = Buffer.byteLength(output, "ascii");
  output += "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
  for (let index = 1; index < objects.length; index += 1) {
    output += String(offsets[index]).padStart(10, "0") + " 00000 n \n";
  }
  output += "trailer\n<< /Size " + String(objects.length) + " /Root 1 0 R >>\nstartxref\n" + String(xrefOffset) + "\n%%EOF\n";
  return Buffer.from(output, "ascii");
}
