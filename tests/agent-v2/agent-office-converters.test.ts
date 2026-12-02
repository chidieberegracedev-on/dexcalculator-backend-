import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import {
  convertDownloadSource,
  markdownToDocx,
  parseCsvForPreview,
  parseSheetsJson,
  sheetsJsonToXlsx,
} from "../../src/server/agent-office-converters.js";

test("DOCX conversion creates a Word Open XML package from Markdown headings, lists and tables", () => {
  const source = [
    "# Savings Plan",
    "",
    "A **clear** guide.",
    "",
    "- Build an emergency fund",
    "- Automate monthly savings",
    "",
    "1. Set the target",
    "2. Review the target",
    "",
    "| Month | Amount |",
    "| --- | ---: |",
    "| January | 250 |",
  ].join("\n");
  const result = markdownToDocx(source, "Savings Plan");
  assert.equal(result.subarray(0, 2).toString("hex"), "504b");
  assert.ok(result.includes(Buffer.from("[Content_Types].xml")));
  assert.ok(result.includes(Buffer.from("word/document.xml")));
  assert.ok(result.includes(Buffer.from("Savings Plan")));
  assert.ok(result.includes(Buffer.from("Build an emergency fund")));
  assert.ok(result.includes(Buffer.from("1. Set the target")));
  assert.ok(result.includes(Buffer.from("<w:tbl>")));
  assert.ok(result.includes(Buffer.from("word/_rels/document.xml.rels")));
});

test("sheets_json converts to a macro-free XLSX package and preserves safe formulas", () => {
  const source = JSON.stringify({
    sheets: [{
      name: "Budget",
      headers: ["Category", "Amount", "Total"],
      rows: [
        ["Rent", 1200, "=SUM(B2:B2)"],
        ["Food", 350, null],
      ],
    }],
  });
  const parsed = parseSheetsJson(source);
  assert.equal(parsed[0]?.rows.length, 2);
  const result = sheetsJsonToXlsx(source);
  assert.equal(result.subarray(0, 2).toString("hex"), "504b");
  assert.ok(result.includes(Buffer.from("xl/workbook.xml")));
  assert.ok(result.includes(Buffer.from("xl/worksheets/sheet1.xml")));
  assert.ok(result.includes(Buffer.from("<f>SUM(B2:B2)</f>")));
  assert.ok(!result.includes(Buffer.from("vbaProject")));
});

test("spreadsheet conversion rejects malformed structures, invalid names and unsafe formulas", () => {
  assert.throws(() => parseSheetsJson('{"sheets":[]}'), /ARTIFACT_SHEETS_JSON_INVALID/);
  const badName = JSON.stringify({
    sheets: [{ name: "Bad/Sheet", headers: ["Value"], rows: [[1]] }],
  });
  assert.throws(() => parseSheetsJson(badName), /ARTIFACT_SHEET_INVALID/);
  const unsafe = JSON.stringify({
    sheets: [{ name: "Budget", headers: ["Formula"], rows: [["=WEBSERVICE(\"https://example.com\")"]] }],
  });
  assert.throws(() => sheetsJsonToXlsx(unsafe), /ARTIFACT_SPREADSHEET_FORMULA_INVALID/);
  const dynamic = JSON.stringify({
    sheets: [{ name: "Budget", headers: ["Formula"], rows: [["=INDIRECT(\"A1\")"]] }],
  });
  assert.throws(() => sheetsJsonToXlsx(dynamic), /ARTIFACT_SPREADSHEET_FORMULA_INVALID/);
});

test("CSV preview handles quoted commas and multi-line records", () => {
  const parsed = parseCsvForPreview('Name,Note\r\nAda,"A, B"\r\nGrace,"First line\nSecond line"');
  assert.deepEqual(parsed.headers, ["Name", "Note"]);
  assert.deepEqual(parsed.rows, [["Ada", "A, B"], ["Grace", "First line\nSecond line"]]);
});

test("supported source and output formats produce correct bytes, MIME and preview kinds", () => {
  const markdown = convertDownloadSource({
    format: "md", sourceFormat: "markdown", content: "# Guide", title: "Guide", fileName: "guide",
  });
  assert.equal(markdown.mimeType, "text/markdown");
  assert.equal(markdown.fileName, "guide.md");
  assert.equal(markdown.previewKind, "markdown");
  assert.equal(markdown.sourceContent, "# Guide");

  const textFile = convertDownloadSource({
    format: "txt", sourceFormat: "plain", content: "Plain text", title: "Notes", fileName: "notes.txt",
  });
  assert.equal(textFile.previewKind, "text");

  const csv = convertDownloadSource({
    format: "csv", sourceFormat: "csv", content: "Name,Total\nAda,10", title: "Totals", fileName: "totals.csv",
  });
  assert.equal(csv.previewKind, "table");
  assert.equal((csv.previewData.sheets as Array<{ rowCount: number }>)[0]?.rowCount, 1);

  const json = convertDownloadSource({
    format: "json", sourceFormat: "json", content: '{"ok":true}', title: "Data", fileName: "data.json",
  });
  assert.equal(json.previewKind, "code");
  assert.equal(json.mimeType, "application/json");

  const html = convertDownloadSource({
    format: "html", sourceFormat: "html", content: "<h1>Source</h1>", title: "Page", fileName: "page.html",
  });
  assert.equal(html.previewKind, "code");
  assert.equal(html.sourceContent, "<h1>Source</h1>");

  const docx = convertDownloadSource({
    format: "docx", sourceFormat: "markdown", content: "# Letter", title: "Letter", fileName: "letter.docx",
  });
  assert.equal(docx.previewKind, "markdown");
  assert.equal(docx.mimeType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(docx.bytes.subarray(0, 2).toString("hex"), "504b");

  const xlsxSource = JSON.stringify({ sheets: [{ name: "Sheet 1", headers: ["A"], rows: [[1]] }] });
  const xlsx = convertDownloadSource({
    format: "xlsx", sourceFormat: "sheets_json", content: xlsxSource, title: "Sheet", fileName: "sheet.xlsx",
  });
  assert.equal(xlsx.previewKind, "table");
  assert.equal(xlsx.mimeType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

  const pdf = convertDownloadSource({
    format: "pdf", sourceFormat: "markdown", content: "# Guide\n\nSaved as PDF.", title: "Guide", fileName: "guide.pdf",
  });
  assert.equal(pdf.previewKind, "pdf");
  assert.equal(pdf.mimeType, "application/pdf");
  assert.ok(pdf.bytes.toString("ascii", 0, 8).startsWith("%PDF-1."));
});

test("format/sourceFormat mismatches and Phase 2b PPTX fail closed", () => {
  assert.throws(() => convertDownloadSource({
    format: "docx", sourceFormat: "plain", content: "Not Markdown", title: "Bad", fileName: "bad.docx",
  }), /ARTIFACT_SOURCE_FORMAT_MISMATCH/);
  assert.throws(() => convertDownloadSource({
    format: "pptx", sourceFormat: "slides_json", content: '{"slides":[]}', title: "Slides", fileName: "slides.pptx",
  }), /ARTIFACT_FORMAT_NOT_READY/);
});
