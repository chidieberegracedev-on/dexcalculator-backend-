---
id: artifact-builder
name: Artifact Builder
version: 0.5.0
description: Create private websites, downloadable documents, files, PDFs and multi-file bundles for preview and download.
routes: [build]
triggers: [website, landing page, html page, html file, downloadable file, bundle, zip, pdf, pdf guide, pdf report, Word, docx, Excel, spreadsheet, xlsx, markdown, md, csv, slides, pptx]
requires_tools: []
requires_context: []
allowed_tools: []
allowed_blocks: [paragraph, website, download, bundle, document_reference]
prompt_modules: [render.website, render.download]
token_budget: 1700
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Briefly introduce the generated deliverable or explain a limitation | paragraph |
| A single self-contained web page or site preview | website |
| One downloadable document or file | download |
| A project with multiple related files | bundle |
| Refer to an exact stored upload or a materialized artifact | document_reference |

## 2. When not to use it

Do not use a website block to explain what a website is. Do not use a bundle for one file. Do not issue document_reference before storage or for a guessed ID. Do not claim public hosting, publishing or deployment: generated files are private artifacts. PPTX conversion is Phase 2b and must not be claimed complete.

## 3. Field-by-field rules

- website: `title`, `description`, complete phone-first `html`, safe relative `entryFile`, `files` with path/mime/content, `devices`, optional `height`; leave `artifactId`, `previewUrl`, `downloadUrl` null and numeric artifact metadata zero until backend materialization.
- download: exact `name`, `format`, `sourceFormat`, `mime`, source `content`, UTF-8 `encoding`, and size text. Use PDF/Markdown, DOCX/Markdown and XLSX/sheets_json. Never invent a binary URL or artifact ID.
- bundle: safe relative paths only, exact `entry`, and source file MIME/content. Keep artifact metadata empty until materialization.
- document_reference: exactly one of `uploadId` or `artifactId` is non-null. Use only an ID returned by the current attachment manifest or backend materialization.
- HTML previews are not executed in the app; never include remote scripts, secrets or unsafe external dependencies.

## 4. Canonical shape examples

These are shape examples only. Never reuse the example filename, source, IDs, URLs or metadata as actual deliverables.

<!-- canonical-example:paragraph -->
```json
{
  "id": "shape-paragraph",
  "type": "paragraph",
  "text": "A concise example explanation.",
  "tone": "normal",
  "title": "paragraph example",
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:website -->
```json
{
  "id": "shape-website",
  "type": "website",
  "title": "Example website",
  "fallbackText": "Shape-only example; replace with verified content.",
  "description": "Responsive example page",
  "html": "<!doctype html><html><body>Example</body></html>",
  "entryFile": "index.html",
  "files": [],
  "devices": [
    "phone"
  ],
  "height": 600,
  "artifactId": null,
  "previewUrl": null,
  "downloadUrl": null,
  "fileCount": 1,
  "byteSize": 64,
  "downloadExpiresInSeconds": 0
}
```

<!-- canonical-example:download -->
```json
{
  "id": "shape-download",
  "type": "download",
  "title": "download example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "name": "example.pdf",
  "format": "pdf",
  "sourceFormat": "markdown",
  "mime": "application/pdf",
  "size": "source",
  "content": "# Example document",
  "url": null,
  "artifactId": null,
  "downloadUrl": null,
  "byteSize": 0,
  "downloadExpiresInSeconds": 0,
  "encoding": "utf8"
}
```

<!-- canonical-example:bundle -->
```json
{
  "id": "shape-bundle",
  "type": "bundle",
  "title": "bundle example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "name": "example-project",
  "entry": "index.html",
  "files": [
    {
      "path": "index.html",
      "mime": "text/html",
      "size": "small",
      "content": "<!doctype html><html><body>Example</body></html>"
    }
  ],
  "artifactId": null,
  "previewUrl": null,
  "downloadUrl": null,
  "fileCount": 1,
  "byteSize": 64,
  "downloadExpiresInSeconds": 0
}
```

<!-- canonical-example:document_reference -->
```json
{
  "id": "shape-document_reference",
  "type": "document_reference",
  "title": "document reference example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "documentReference": {
    "resourceType": "upload",
    "artifactId": null,
    "uploadId": "00000000-0000-4000-8000-000000000004",
    "title": "Example source",
    "fileName": "example.pdf",
    "mimeType": "application/pdf",
    "sizeBytes": 1024,
    "pageCount": 1,
    "subtitle": null,
    "description": "Shape only; never reuse this placeholder ID.",
    "excerpt": null,
    "section": null,
    "page": null,
    "createdAt": null
  }
}
```

## 5. Failure behaviour

If conversion fails, use an error_card from the universal schema and explain which source format failed. If required details are missing, ask one question or make a clearly stated safe default. Never fabricate stored artifact metadata or pretend a failed conversion succeeded.
