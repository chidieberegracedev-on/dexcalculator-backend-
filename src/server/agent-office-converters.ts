import { Buffer } from "node:buffer";
import { renderMarkdownToPdf } from "./agent-pdf.js";

export type DownloadFormat = "pdf" | "md" | "txt" | "csv" | "json" | "html" | "docx" | "xlsx" | "pptx";
export type DownloadSourceFormat = "markdown" | "plain" | "csv" | "json" | "html" | "sheets_json" | "slides_json" | "files";
export type ArtifactPreviewKind = "pdf" | "markdown" | "text" | "code" | "table" | "slides" | "website" | "image";

export interface ParsedSheet {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

export interface DownloadConversion {
  bytes: Buffer;
  fileName: string;
  mimeType: string;
  format: DownloadFormat;
  sourceFormat: DownloadSourceFormat;
  previewKind: ArtifactPreviewKind;
  sourceContent: string;
  previewData: Record<string, unknown>;
}

const FORMATS = new Set<DownloadFormat>(["pdf","md","txt","csv","json","html","docx","xlsx","pptx"]);
const SOURCE_FORMATS = new Set<DownloadSourceFormat>(["markdown","plain","csv","json","html","sheets_json","slides_json","files"]);
const MIME_BY_FORMAT: Record<DownloadFormat, string> = {
  pdf: "application/pdf",
  md: "text/markdown",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  html: "text/html",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function xml(value: unknown): string {
  return String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;").replace(/'/g,"&apos;");
}

function zipStore(files: Array<{ path: string; bytes: Buffer }>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const crc32 = (data: Buffer): number => {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  for (const file of files) {
    const name = Buffer.from(file.path, "utf8");
    const crc = crc32(file.bytes);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50,0);
    header.writeUInt16LE(20,4);
    header.writeUInt16LE(0x0800,6);
    header.writeUInt16LE(0,8);
    header.writeUInt16LE(0,10);
    header.writeUInt16LE(0x21,12);
    header.writeUInt32LE(crc,14);
    header.writeUInt32LE(file.bytes.length,18);
    header.writeUInt32LE(file.bytes.length,22);
    header.writeUInt16LE(name.length,26);
    header.writeUInt16LE(0,28);
    local.push(header,name,file.bytes);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50,0);
    dir.writeUInt16LE(20,4);
    dir.writeUInt16LE(20,6);
    dir.writeUInt16LE(0x0800,8);
    dir.writeUInt16LE(0,10);
    dir.writeUInt16LE(0,12);
    dir.writeUInt16LE(0x21,14);
    dir.writeUInt32LE(crc,16);
    dir.writeUInt32LE(file.bytes.length,20);
    dir.writeUInt32LE(file.bytes.length,24);
    dir.writeUInt16LE(name.length,28);
    dir.writeUInt16LE(0,30);
    dir.writeUInt16LE(0,32);
    dir.writeUInt16LE(0,34);
    dir.writeUInt16LE(0,36);
    dir.writeUInt32LE(0,38);
    dir.writeUInt32LE(offset,42);
    central.push(dir,name);
    offset += header.length + name.length + file.bytes.length;
  }
  const directoryBytes = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(0,4);
  end.writeUInt16LE(0,6);
  end.writeUInt16LE(files.length,8);
  end.writeUInt16LE(files.length,10);
  end.writeUInt32LE(directoryBytes,12);
  end.writeUInt32LE(offset,16);
  end.writeUInt16LE(0,20);
  return Buffer.concat([...local,...central,end].map((part) => Uint8Array.from(part)));
}

function paragraphRuns(value: string): string {
  const tokens = value.match(/\\*\\*[^*]+\\*\\*|\\*[^*]+\\*|\\x60[^\\x60]+\\x60|[^*\\x60]+/g) ?? [];
  return tokens.map((token) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return "<w:r><w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">" + xml(token.slice(2,-2)) + "</w:t></w:r>";
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return "<w:r><w:rPr><w:i/></w:rPr><w:t xml:space=\"preserve\">" + xml(token.slice(1,-1)) + "</w:t></w:r>";
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return "<w:r><w:rPr><w:rFonts w:ascii=\"Consolas\"/></w:rPr><w:t xml:space=\"preserve\">" + xml(token.slice(1,-1)) + "</w:t></w:r>";
    }
    return "<w:r><w:t xml:space=\"preserve\">" + xml(token) + "</w:t></w:r>";
  }).join("");
}

function markdownTable(lines: string[], start: number): { xml: string; next: number } | null {
  if (!lines[start]?.trim().startsWith("|") || !lines[start + 1]?.trim().startsWith("|")) return null;
  const cells = (line: string) => line.trim().replace(/^\|/,"").replace(/\|$/,"").split("|").map(value=>value.trim());
  const headers = cells(lines[start]);
  const separator = cells(lines[start+1]);
  if (!separator.length || !separator.every(value => /^:?-{3,}:?$/.test(value))) return null;
  const rows: string[][] = [];
  let next = start + 2;
  while (next < lines.length && lines[next]!.trim().startsWith("|")) {
    rows.push(cells(lines[next]!));
    next += 1;
  }
  const allRows = [headers,...rows];
  const tableRows = allRows.map((row) => {
    const cellsXml = headers.map((_header,index) => {
      const value = row[index] ?? "";
      return "<w:tc><w:tcPr><w:tcW w:w=\"2400\" w:type=\"dxa\"/></w:tcPr><w:p>" + paragraphRuns(value) + "</w:p></w:tc>";
    }).join("");
    return "<w:tr>" + cellsXml + "</w:tr>";
  }).join("");
  const tableXml = "<w:tbl><w:tblPr><w:tblBorders><w:top w:val=\"single\" w:sz=\"4\"/><w:left w:val=\"single\" w:sz=\"4\"/><w:bottom w:val=\"single\" w:sz=\"4\"/><w:right w:val=\"single\" w:sz=\"4\"/><w:insideH w:val=\"single\" w:sz=\"4\"/><w:insideV w:val=\"single\" w:sz=\"4\"/></w:tblBorders></w:tblPr>" + tableRows + "</w:tbl>";
  return { xml: tableXml, next };
}

export function markdownToDocx(markdown: string, title: string): Buffer {
  const lines = markdown.replace(/\r\n?/g,"\n").split("\n");
  const body: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const value = lines[index]!.trim();
    if (!value) { index += 1; continue; }
    const table = markdownTable(lines,index);
    if (table) { body.push(table.xml); index = table.next; continue; }
    const heading = /^(#{1,3})\s+(.+)$/.exec(value);
    if (heading) {
      const level = heading[1]!.length;
      const style = level === 1 ? "Title" : "Heading" + level;
      body.push("<w:p><w:pPr><w:pStyle w:val=\"" + style + "\"/></w:pPr>" + paragraphRuns(heading[2]!) + "</w:p>");
      index += 1; continue;
    }
    const bullet = /^[-*+]\\s+(.+)$/.exec(value);
    if (bullet) {
      body.push("<w:p>" + paragraphRuns("• " + bullet[1]!) + "</w:p>");
      index += 1; continue;
    }
    const numbered = /^(\\d+)[.)]\\s+(.+)$/.exec(value);
    if (numbered) {
      body.push("<w:p>" + paragraphRuns(numbered[1] + ". " + numbered[2]!) + "</w:p>");
      index += 1; continue;
    }
    const paragraph: string[] = [value];
    index += 1;
    while (index < lines.length && lines[index]!.trim()
      && !/^(#{1,3})\s+/.test(lines[index]!.trim())
      && !/^[-*+]\s+/.test(lines[index]!.trim())
      && !/^\d+[.)]\s+/.test(lines[index]!.trim())
      && !lines[index]!.trim().startsWith("|")) {
      paragraph.push(lines[index]!.trim());
      index += 1;
    }
    body.push("<w:p>" + paragraphRuns(paragraph.join(" ")) + "</w:p>");
  }
  if (!body.length) throw new Error("ARTIFACT_DOCUMENT_EMPTY");
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + "<w:body>" + body.join("") + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/></w:style>'
    + '<w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/></w:style>'
    + "</w:styles>";
  const packageFiles = [
    { path:"[Content_Types].xml", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
    { path:"_rels/.rels", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { path:"word/document.xml", content:documentXml },
    { path:"word/styles.xml", content:styles },
    { path:"word/_rels/document.xml.rels", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
  ];
  void title;
  return zipStore(packageFiles.map(file=>({path:file.path,bytes:Buffer.from(file.content,"utf8")})));
}

export function parseSheetsJson(source: string): ParsedSheet[] {
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("ARTIFACT_SHEETS_JSON_INVALID"); }
  if (!isRecord(parsed) || !Array.isArray(parsed.sheets) || parsed.sheets.length < 1 || parsed.sheets.length > 30) {
    throw new Error("ARTIFACT_SHEETS_JSON_INVALID");
  }
  const names = new Set<string>();
  return parsed.sheets.map((raw) => {
    if (!isRecord(raw) || typeof raw.name !== "string" || !Array.isArray(raw.headers) || !Array.isArray(raw.rows)) {
      throw new Error("ARTIFACT_SHEET_INVALID");
    }
        const name = raw.name.trim().slice(0,31);
    const invalidSheetName = ["[", "]", ":", "*", "?", "/", "\\"].some((character) => name.includes(character));
    if (!name || invalidSheetName || names.has(name.toLowerCase())
      || raw.headers.length < 1 || raw.headers.length > 80 || raw.rows.length > 20000) {
      throw new Error("ARTIFACT_SHEET_INVALID");
    }
    names.add(name.toLowerCase());
    const headers = raw.headers.map((value) => {
      if (typeof value !== "string" || value.length > 500) throw new Error("ARTIFACT_SHEET_HEADER_INVALID");
      return value;
    });
    const rows = raw.rows.map((rawRow) => {
      if (!Array.isArray(rawRow) || rawRow.length !== headers.length) throw new Error("ARTIFACT_SHEET_ROW_INVALID");
      return rawRow.map((value) => {
        if (value === null || value === "") return null;
        if (typeof value === "number" && Number.isFinite(value)) return value;
        if (typeof value === "string" && value.length <= 20000) return value;
        throw new Error("ARTIFACT_SHEET_CELL_INVALID");
      });
    });
    return { name, headers, rows };
  });
}

function spreadsheetColumn(index: number): string {
  let value = index + 1, result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

export function sheetsJsonToXlsx(source: string): Buffer {
  const sheets = parseSheetsJson(source);
  const workbookSheets = sheets.map((sheet,index) => '<sheet name="' + xml(sheet.name) + '" sheetId="' + (index+1) + '" r:id="rId' + (index+1) + '"/>').join("");
  const contentOverrides = sheets.map((_sheet,index) => '<Override PartName="/xl/worksheets/sheet' + (index+1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("");
  const rels = sheets.map((_sheet,index) => '<Relationship Id="rId' + (index+1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (index+1) + '.xml"/>').join("");
  const files = [
    { path:"[Content_Types].xml", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + contentOverrides + "</Types>" },
    { path:"_rels/.rels", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { path:"xl/workbook.xml", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + workbookSheets + "</sheets></workbook>" },
    { path:"xl/_rels/workbook.xml.rels", content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + "</Relationships>" },
  ];
  sheets.forEach((sheet,sheetIndex) => {
    const rows = [sheet.headers,...sheet.rows];
    const sheetRows = rows.map((row,rowIndex) => {
      const cells = row.map((value,columnIndex) => {
        const ref = spreadsheetColumn(columnIndex) + (rowIndex+1);
        if (value === null || value === "") return '<c r="' + ref + '"/>';
        if (typeof value === "number") return '<c r="' + ref + '"><v>' + String(value) + "</v></c>";
        if (value.startsWith("=")) {
          const formula = value.slice(1).trim();
          if (!formula || formula.length > 500 || !/^[A-Za-z0-9_\s()+\-*/^.,:$%<>=!'"&]+$/.test(formula)
            || /\[[^\]]+\]|DDE|WEBSERVICE|HYPERLINK|INDIRECT|RTD|CALL|EXEC|REGISTER\\.ID/i.test(formula)) {
            throw new Error("ARTIFACT_SPREADSHEET_FORMULA_INVALID");
          }
          return '<c r="' + ref + '"><f>' + xml(formula) + "</f></c>";
        }
        return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value) + "</t></is></c>";
      }).join("");
      return '<row r="' + (rowIndex+1) + '">' + cells + "</row>";
    }).join("");
    files.push({
      path:"xl/worksheets/sheet" + (sheetIndex+1) + ".xml",
      content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheetRows + "</sheetData></worksheet>",
    });
  });
  return zipStore(files.map(file=>({path:file.path,bytes:Buffer.from(file.content,"utf8")})));
}

export function parseCsvForPreview(source: string): { headers: string[]; rows: Array<Array<string>> } {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i=0;i<source.length;i+=1) {
    const char = source[i]!;
    if (char === '"' && quoted && source[i+1] === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i+1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some(value=>value.length)) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some(value=>value.length)) rows.push(row);
  return { headers:rows[0] ?? [], rows:rows.slice(1) };
}

export function convertDownloadSource(args: {
  format: string;
  sourceFormat: string;
  content: string;
  title: string;
  fileName: string;
}): DownloadConversion {
  const format = args.format.toLowerCase() as DownloadFormat;
  const sourceFormat = args.sourceFormat.toLowerCase() as DownloadSourceFormat;
  if (!FORMATS.has(format) || !SOURCE_FORMATS.has(sourceFormat)) throw new Error("ARTIFACT_FORMAT_INVALID");
  const expected: Partial<Record<DownloadFormat, DownloadSourceFormat>> = {
    pdf: "markdown", md: "markdown", txt: "plain", csv: "csv", json: "json",
    html: "html", docx: "markdown", xlsx: "sheets_json", pptx: "slides_json",
  };
  if (expected[format] !== sourceFormat) throw new Error("ARTIFACT_SOURCE_FORMAT_MISMATCH");
  if (!args.content.trim()) throw new Error("ARTIFACT_SOURCE_EMPTY");
  if (Buffer.byteLength(args.content,"utf8") > 2*1024*1024) throw new Error("ARTIFACT_SOURCE_TOO_LARGE");
  if (format === "pptx") throw new Error("ARTIFACT_FORMAT_NOT_READY");
  let bytes: Buffer;
  let previewKind: ArtifactPreviewKind;
  let previewData: Record<string, unknown> = {};
  if (format === "pdf") {
    bytes = renderMarkdownToPdf(args.content,{title:args.title});
    previewKind = "pdf";
  } else if (format === "docx") {
    bytes = markdownToDocx(args.content,args.title);
    previewKind = "markdown";
  } else if (format === "xlsx") {
    const sheets = parseSheetsJson(args.content);
    bytes = sheetsJsonToXlsx(args.content);
    previewKind = "table";
    previewData = { sheets: sheets.map(sheet=>({name:sheet.name,headers:sheet.headers,rowCount:sheet.rows.length,rows:sheet.rows.slice(0,50)})) };
  } else if (format === "csv") {
    const csv = parseCsvForPreview(args.content);
    if (!csv.headers.length) throw new Error("ARTIFACT_CSV_INVALID");
    bytes = Buffer.from(args.content,"utf8");
    previewKind = "table";
    previewData = { sheets:[{name:"CSV",headers:csv.headers,rowCount:csv.rows.length,rows:csv.rows.slice(0,50)}] };
  } else if (format === "json") {
    try { JSON.parse(args.content); } catch { throw new Error("ARTIFACT_JSON_INVALID"); }
    bytes = Buffer.from(args.content,"utf8");
    previewKind = "code";
  } else if (format === "html") {
    bytes = Buffer.from(args.content,"utf8");
    previewKind = "code";
  } else {
    bytes = Buffer.from(args.content,"utf8");
    previewKind = format === "md" ? "markdown" : "text";
  }
  const extension = format;
  let fileName = args.fileName.trim()
    .replace(/[\\/\\u0000-\\u001f\\u007f]/g, "_")
    .replace(/[^\\p{L}\\p{N}._() -]/gu, "_")
    .replace(/^\\.+/, "")
    .slice(0, 120) || "download";
  if (!fileName.toLowerCase().endsWith("." + extension)) {
    fileName = fileName.replace(/\.[^.]+$/,"") + "." + extension;
  }
  return {
    bytes,fileName,mimeType:MIME_BY_FORMAT[format],format,sourceFormat,
    previewKind,sourceContent:args.content,previewData,
  };
}
