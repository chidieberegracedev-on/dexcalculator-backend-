# DexCalc AI — Visualisation and Website Preview Upgrade v2

**Scope:** additive upgrade to the existing Android response-rendering and private artifact system.
**Does not replace:** Stage 1/2 renderers, chat shell, composer, attachments, thinking indicator, navigation or the current Vercel deployment.
**Canonical API response version:** 1.0.

## 1. Protected application UI

Do not redesign, move, recolour, replace or re-time:

- The existing AI chat composer / typing panel and attachment controls.
- The exact existing sparkle/star thinking icon, artwork, size, position, shimmer/pulse animation and timing.
- The existing thinking progress row and expandable thought summary.
- Chat top navigation, history, new chat, status-bar handling or surrounding navigation.
- Existing Inter response typography and Stage 1/2 block renderers.

This is an additive expansion of chart, diagram and website/file content only.

## 2. Charts — data-driven and interactive

The existing strict `chart` response schema already includes the fields for the expanded chart. Keep the current field names and render existing payloads unchanged.

### Contract

```json
{
  "id": "chart-cashflow-01",
  "type": "chart",
  "title": "Monthly cash flow",
  "description": "Actual figures from the supplied budget.",
  "fallbackText": "A chart comparing monthly cash flow.",
  "chart": {
    "chartType": "line",
    "headline": "₦1.68m in March",
    "takeaway": "Cash flow improved over the last three months.",
    "xAxisLabel": "Month",
    "yAxisLabel": "Amount",
    "xLabels": ["Jan", "Feb", "Mar"],
    "valuePrefix": "₦",
    "valueSuffix": "",
    "legendVisible": true,
    "isSample": false,
    "lineStyle": "smooth",
    "showPointMarkers": true,
    "showAreaFill": true,
    "interaction": {
      "inspectable": true,
      "showStatistics": true,
      "showRangeSelector": false,
      "allowDataEditing": false,
      "rangeOptions": ["ALL"],
      "defaultRange": "ALL"
    },
    "series": [
      {
        "id": "actual",
        "label": "Actual",
        "points": [
          {"label": "Jan", "value": 1200000, "xValue": null, "secondaryValue": null},
          {"label": "Feb", "value": 1450000, "xValue": null, "secondaryValue": null},
          {"label": "Mar", "value": 1675000, "xValue": null, "secondaryValue": null}
        ]
      },
      {
        "id": "target",
        "label": "Target",
        "points": [
          {"label": "Jan", "value": 1300000, "xValue": null, "secondaryValue": null},
          {"label": "Feb", "value": 1400000, "xValue": null, "secondaryValue": null},
          {"label": "Mar", "value": 1500000, "xValue": null, "secondaryValue": null}
        ]
      }
    ]
  }
}
```

### Rendering requirements

- Support `line`, `bar`, `scatter`, `area` and `donut`.
- Use a smooth path for time-series line/area charts, restrained fill, visible marker where the selected point is, and a subtle crosshair/value label while inspecting.
- Support multiple series and an accurate legend. Do not collapse a multi-series dataset into a single line.
- Use `xLabels`, axis labels and value prefix/suffix. Keep raw values numeric.
- Derive High, Low, Average and Change from the exact data visible in the selected range. Never accept invented statistic values from the model.
- Show range controls `1M / 3M / 6M / 12M / ALL` only when the series has enough ordered time points. Otherwise use `ALL`.
- `allowDataEditing` enables local visual experimentation only. It must not modify Room, saved calculations, goals, plans or financial records.
- If no numeric points exist, show a clear no-data/fallback state. Never draw a decorative fabricated line.
- Any illustrative dataset must set `isSample: true` and be visibly labelled as sample.

### Acceptance

1. A two-series chart renders two distinct series and legend.
2. Touch/drag inspection displays the correct label and value.
3. High, Low, Average and Change match the plotted data.
4. Range changes use only points that belong to that range.
5. Editing is possible only when `allowDataEditing: true` and does not persist financial changes.
6. Empty or invalid data never produces a fake chart.

## 3. Diagrams — meaningful graphs, not generic linked buttons

Keep the existing diagram schema and support:

- `nodes[]`: id, text, description, groupId, category, status, x, y, icon.
- `edges[]`: from, to, label, directed, relation, status.
- `layout`: direction, spacing, allowPanZoom, showMiniMap.
- `groups[]`: id, label, description, tone, nodeIds.

### Rendering requirements

**Inline response card**
- Show a legible miniature/overview with the diagram title and meaningful group/stage labels.
- Provide a compact Expand control.
- Never squeeze all nodes into a tiny unreadable single row.

**Expanded canvas**
- Near-full available height, retaining the existing system status area and chat composer behaviour.
- Smooth pan and pinch zoom; Fit/reset control; minimap when `showMiniMap` is true.
- Use `layout.direction` (`LR`, `TB`, `AUTO`) and `layout.spacing`.
- Groups should render as visually distinct swimlanes/sections when supplied.
- Edges must visibly connect the correct nodes, show direction arrows when `directed` is true, and display labels where provided.
- Distinguish `flow`, `dependency`, `conditional`, `feedback`, `association` and `sequence` relations.
- Use node `category`, `status`, description and icon semantically. Active/completed/warning/failed states must be visually distinguishable.
- Tapping a node highlights it and its immediate connected nodes/edges, and opens a compact detail panel containing its description and incoming/outgoing connection labels.
- Coordinate hints are optional and normalized 0–1000. When x/y are null, use a real graph layout algorithm; do not assume the graph is a fixed 5-column matrix.
- A substantial workflow/architecture diagram will often need 6–20 meaningful nodes, but node count must reflect the actual problem. Do not inflate trivial diagrams.

### Acceptance

Test a 15-node graph over five groups, a simple 3-node diagram, a decision tree and a graph with feedback/dependency edges. All must remain readable, selectable and zoomable. An empty graph should render fallback text, not an empty canvas.


### Interactive calculators

The Agent Lab prototype's compound-growth slider is an interactive calculator, not a static `calculation_card`.

- New canonical block: `interactive_calculator`.
- The block carries a registered `calculatorId`, input definitions and a result display definition.
- Android advertises locally supported calculator IDs in `clientContext.availableCalculatorIds`.
- The backend may emit a widget only for an ID present in that list.
- Every input ID and result ID maps to a registered local calculator-engine key.
- Android recalculates after every user adjustment using the existing deterministic calculator engine.
- The backend schema does not accept arbitrary formulas, HTML, JavaScript, expression strings or executable code.
- The result object contains presentation metadata only. The initial and subsequent result values are computed locally.
- Local slider/number edits are ephemeral. They do not mutate Room, history, plans, goals or financial records.
- When the app does not advertise a compatible calculator, use an existing `calculation_card` or prose instead.

Acceptance: test a compound-growth widget with monthly contribution, annual rate and years inputs; verify slider bounds and steps, live recomputation, currency formatting, unsupported-ID fallback, and no persistence of exploratory edits.


## 4. Canonical Stage 3 block types

The Agent Block Spec names these blocks `website`, `download` and `bundle`. Use these canonical names for new responses. The backend still accepts the earlier `website_preview` and `file_artifact` forms for backward compatibility.

### 4.1 Website

Canonical input:

```json
{
  "id": "website-01",
  "type": "website",
  "title": "NeuraFlow landing page",
  "fallbackText": "A responsive NeuraFlow website preview.",
  "description": "A phone-first product landing page.",
  "html": "<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><style>body{font-family:system-ui}</style></head><body><h1>NeuraFlow</h1><script>document.title='NeuraFlow'</script></body></html>",
  "entryFile": "index.html",
  "files": [
    {"path": "styles/site.css", "mime": "text/css", "content": "body{margin:0}"}
  ],
  "devices": ["phone", "tablet", "desktop"],
  "height": null,
  "artifactId": null,
  "previewUrl": null,
  "downloadUrl": null,
  "fileCount": 0,
  "byteSize": 0,
  "downloadExpiresInSeconds": 0
}
```

- `html` is the self-contained preview entry document. It must include inline CSS and JavaScript.
- `files[]` are companion source files included in the downloadable project. Each object is `{path,mime,content}`.
- The preview entry must not fetch companion files. No remote scripts, fonts, styles, images, APIs, network calls or credentials.
- After the backend saves it, HTML/source contents are removed from the persisted response and replaced by artifact metadata. The returned `files[]` retains `path`, `mime` and an empty `content` only to satisfy the strict response shape.
- The website artifact includes an isolated preview URL and a ZIP download URL.

### 4.2 Download

Canonical input:

```json
{
  "id": "download-01",
  "type": "download",
  "title": "Landing page source",
  "fallbackText": "Download the HTML source file.",
  "name": "landing-page.html",
  "mime": "text/html",
  "size": "0 B",
  "content": "<!doctype html><html><body><h1>Landing page</h1></body></html>",
  "url": null,
  "artifactId": null,
  "downloadUrl": null,
  "byteSize": 0,
  "downloadExpiresInSeconds": 0
}
```

- `content` contains actual UTF-8 file data; `url` must be null on model output.
- Backend stores the file privately and replaces content with an empty string, then returns artifactId, byteSize and a temporary signed downloadUrl.
- Do not invent a public URL.
- This endpoint supports the text/code MIME formats configured by the backend. Do not claim a binary Word/Excel/PDF file is produced unless the backend file generator supports it.

### 4.3 Bundle

Canonical input:

```json
{
  "id": "bundle-01",
  "type": "bundle",
  "title": "NeuraFlow source project",
  "fallbackText": "A ZIP containing the website project files.",
  "name": "neuraflow-project.zip",
  "entry": "index.html",
  "files": [
    {"path": "index.html", "mime": "text/html", "size": "0 B", "content": "<!doctype html><html><body><h1>NeuraFlow</h1></body></html>"},
    {"path": "styles/site.css", "mime": "text/css", "size": "0 B", "content": "body{margin:0}"},
    {"path": "scripts/app.js", "mime": "application/javascript", "size": "0 B", "content": "document.title='NeuraFlow'"}
  ],
  "artifactId": null,
  "previewUrl": null,
  "downloadUrl": null,
  "fileCount": 0,
  "byteSize": 0,
  "downloadExpiresInSeconds": 0
}
```

- `entry` must reference an HTML file inside `files[]`.
- The backend creates an isolated preview of the entry file and a ZIP of the full project source.
- Source contents are cleared from the persisted response but the file paths, MIME values and sizes remain.
- The backend also stores private source-file objects so Android can request an individual file download.
- Maximum bundle source size is 10 MiB; maximum 5 MiB per text file; maximum 12 files; directory depth and traversal are validated.

## 5. Website preview — Claude app style

This is the approved product direction from the supplied screenshots:

- Preview surface uses approximately 90–92% of the available chat area, but the existing composer remains in its current position and style.
- Top bar is dark and minimal: close icon on the left, filename centred, compact refresh/device/overflow controls on the right.
- Use individual icon controls, not wide action buttons.
- Main preview area occupies the remaining space and scrolls independently.
- Device options: Phone, Tablet, Desktop. Switching device changes the WebView viewport width; it must not merely scale the same viewport image.
- Overflow menu items: Preview (selected state), Code, Publish, Copy, Download and Share.
- Publish is unavailable in this stage because public hosting is not connected. Show a clear unavailable state; never pretend local preview is published.
- Code opens the actual generated source, with a copy action.
- Copy copies the actual source on a deliberate user tap.
- Download obtains the private ZIP or single-file download on a deliberate user tap.
- Share uses Android's system share sheet after resolving the actual artifact URL/file.
- Preview state labels: Loading, Ready, Blocked, Error and Expired. Expired links are refreshed without asking the model to regenerate the website.
- No persistent footer bar of large buttons. Use icon-only toolbar controls and the overflow menu.

## 6. Secure Android preview

Generated HTML is untrusted code. Its isolated preview must never have a bridge into DexCalc or access to user credentials/data.

- Fetch `previewUrl` as a one-off HTTP response, then load the returned HTML into a dedicated WebView with null or `about:blank` base URL using `loadDataWithBaseURL`.
- Enable JavaScript only because a deliberately interactive preview requires it.
- Disable file access, content access, DOM storage, database storage, geolocation, mixed content, popups, window opening and permission requests.
- Never call `addJavascriptInterface`.
- Block all network requests initiated by the generated page. The page should use inline styles/scripts, inline SVG and data/blob assets only.
- Block page-initiated downloads. Downloads happen only from DexCalc's trusted toolbar/card.
- Block top-level navigation. If an external link is tapped, ask the user before opening it in the system browser.
- Apply the backend CSP and Android WebView restrictions together. Do not relax the CSP to make broken external assets work.
- Handle WebView render-process loss, timeout, malformed HTML and expired preview URLs with explicit Error/Blocked states and Reload/Refresh actions.

## 7. Backend endpoints

All endpoints below use the existing backend base URL and Supabase user JWT where specified.

- `POST /api/v1/agent/artifacts/resolve` — authenticated request `{ "artifactId": "UUID" }`; returns refreshed preview/download links.
- `POST /api/v1/agent/artifacts/resolve-file` — authenticated request `{ "artifactId": "UUID", "path": "styles/site.css" }`; returns one short-lived signed download URL for a bundle file.
- `GET /api/v1/agent/artifacts/preview?artifactId=UUID&token=...` — short-lived signed preview capability URL; returns HTML with restrictive CSP.

Never persist signed URLs in conversation history. Persist artifact IDs and file paths, then resolve links when the user opens/uses an artifact.

## 8. Acceptance checklist

1. Existing v1.0 Stage 1/2 payloads still parse and render.
2. Canonical `website`, `download`, and `bundle` payloads are accepted; legacy `website_preview` and `file_artifact` remain supported.
3. Website source is persisted; preview and ZIP refer to the same source version.
4. Bundle tree is correct and per-file downloads resolve only for the owning user.
5. Expired preview/download links can be refreshed without starting a new AI run.
6. Cross-user artifact IDs and file paths return not found.
7. HTML preview attempts to fetch the network, read local files, open a popup, access storage or navigate away; each attempt is blocked.
8. Device modes genuinely change viewport width.
9. Overflow menu actions perform the advertised actions or honestly state that publishing is not available.
10. Composer, exact sparkle/thinking UI, Inter typography, chat navigation and Stage 1/2 renderers remain unchanged.
11. Run backend contract validation and CI; run Android tests and build. Report exact results and outstanding physical-device checks.
