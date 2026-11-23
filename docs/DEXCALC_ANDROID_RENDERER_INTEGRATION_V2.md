# DexCalc Android Renderer Integration v2

**Audience:** Google AI Studio Android frontend implementation
**Contract version:** Agent response v1.0, renderer expansion v2
**Scope:** Add chart, diagram, interactive calculator, website preview, single-file download and multi-file bundle support to the existing agent UI.
**Protected:** Existing chat shell, composer, attachment controls, thinking indicator, history/navigation, Stage 1/2 renderers and all working app behavior.

This document is the Android-facing integration guide. The strict response schema remains the field-level source of truth:
- `src/server/agent-response-contract.ts`
- `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json`
- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md`

## 1. API connection

Production base URL:

```text
https://dexcalculator-backend.vercel.app
```

Every authenticated endpoint uses:

```http
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
```

Never put the OpenAI API key, Supabase secret key or service-role key in Android.

### 1.1 Start a chat turn

`POST /api/v1/agent/start`

```json
{
  "prompt": "Show my monthly cash flow as a chart and explain the trend.",
  "conversationId": "existing-thread-uuid-or-null",
  "clientMessageId": "new-uuid-for-this-send",
  "attachmentIds": [],
  "clientContext": {
    "timezone": "Africa/Lagos",
    "defaultCurrency": "NGN",
    "locale": "en",
    "currentRoute": "ai_agent",
    "availableToolIds": ["calc.run"],
    "availableCalculatorIds": ["<IDs actually registered by this Android build>"]
  }
}
```

Generate one `clientMessageId` per intentional send. Reuse it only for network retries of that same send. Create a new one for the next send.

The successful response is a run envelope. Relevant fields include:

```json
{
  "ok": true,
  "threadId": "thread-uuid",
  "conversationId": "thread-uuid",
  "runId": "run-uuid",
  "interactionId": "provider-interaction-id-or-null",
  "status": "completed",
  "events": [],
  "messages": [],
  "structuredResponse": {
    "version": "1.0",
    "schemaVersion": "1.0",
    "mode": "answer",
    "title": null,
    "summaryText": "Plain-text fallback.",
    "blocks": [],
    "continuationSuggestions": [],
    "continuationChips": [],
    "isPartial": false,
    "partialReason": null
  },
  "assistant": {},
  "pendingToolRequests": [],
  "pendingApprovals": []
}
```

Select one authoritative response: prefer `structuredResponse`; use `assistant` only as a legacy fallback. Do not render both. Preserve the order of `blocks[]`. Do not render `summaryText` as an extra paragraph when blocks are present.

### 1.2 Poll an active run

`GET /api/v1/agent/status?runId=<run-uuid>`

Use the same Supabase bearer token. Poll only while the run is queued/running. Stop polling on completed, awaiting-tool, awaiting-approval, failed or cancelled. Render `structuredResponse` by the same rules as the start response.

### 1.3 Continue local Android tool execution

`POST /api/v1/agent/continue`

This endpoint is for the existing local-tool lifecycle only. If the run returns `pendingToolRequests[]`, Android validates the tool IDs and arguments against its local allowlist, executes through existing repositories/calculator engines/device APIs, and sends the exact results with `runId`, `interactionId` and `toolCallId`. Do not use this endpoint to fetch a chart, diagram or website block.

## 2. Renderer map

| Canonical block type | Android renderer | Interaction |
|---|---|---|
| `chart` | `AgentChartBlock` | Inspect points, select range, optionally edit local visual data |
| `diagram` | `AgentDiagramBlock` | Inline overview, expand, pan/zoom, inspect nodes |
| `interactive_calculator` | `AgentInteractiveCalculatorBlock` | Adjust registered inputs and recalculate locally |
| `website` | `AgentWebsiteArtifactCard` + `AgentWebsitePreview` | Open isolated preview, inspect code, download ZIP, share |
| `download` | `AgentDownloadCard` | Download one generated text/source file |
| `bundle` | `AgentBundleCard` | Browse project files, download ZIP or resolve an individual file |

Unknown types must not crash the feed. Use a known block's `fallbackText`; skip unknown blocks with no usable fallback. Existing canonical block renderers remain unchanged.

## 3. Charts

Block envelope:

- `id`, `type: "chart"`, `title`, `description`, `fallbackText`
- `chart.chartType`: `line`, `bar`, `scatter`, `area`, `donut`
- `chart.xAxisLabel`, `yAxisLabel`, `valuePrefix`, `valueSuffix`, `legendVisible`
- `chart.series[]`: `id`, `label`, `points[]`
- Each point: `label`, numeric `value`, nullable numeric `xValue`, nullable numeric `secondaryValue`
- `chart.headline`, `takeaway`, `xLabels`, `isSample`
- `chart.lineStyle`: `straight`, `smooth`, `step`
- `chart.showPointMarkers`, `showAreaFill`
- `chart.interaction`: `inspectable`, `showStatistics`, `showRangeSelector`, `allowDataEditing`, `rangeOptions`, `defaultRange`

### Visual treatment from Agent Lab

Render an inline dark card with title/label, a clear headline value, optional change badge, a compact explanatory line and the graph. Preserve multiple series and show a legend when enabled. Use the Agent Lab visual language for these new blocks: dark elevated surface, restrained green data accent, muted labels, readable white values and rounded controls.

Touch/drag inspection selects the nearest data point and displays its exact label/value with a marker/crosshair. Range controls are driven by the supplied range options. Derive High, Low, Average and Change from the exact visible series/range; never accept model-supplied statistics. Show an Edit data control only when `allowDataEditing` is true. Editing is local visual experimentation and must not persist to Room or financial records.

Never fabricate a chart when data are empty or invalid. Use `fallbackText`. Clearly label sample data when `isSample` is true.

## 4. Diagrams

Block envelope:

- `id`, `type: "diagram"`, `title`, `fallbackText`
- `diagram.label`, `highlight`, `isSample`
- `diagram.nodes[]`: `id`, `text`, `description`, `groupId`, `category`, `status`, nullable `x`, nullable `y`, nullable `icon`
- `diagram.edges[]`: `from`, `to`, `label`, `directed`, `relation`, `status`
- `diagram.layout`: `direction` (LR/TB/AUTO), `spacing`, `allowPanZoom`, `showMiniMap`
- `diagram.groups[]`: `id`, `label`, `description`, `tone`, `nodeIds`

### Visual treatment from Agent Lab

Inline: show a legible graph overview with title, meaningful stage/group labels, node count and an Expand control. Do not compress a large graph into a tiny row of generic buttons.

Expanded: open a near-full-height canvas/sheet, with fit/reset, pan and pinch zoom, optional minimap, directional edges and group swimlanes. Tapping a node highlights it and its connected edges, then shows a compact detail panel with description and incoming/outgoing connections. Use a real graph layout algorithm when coordinates are null; do not assume a fixed matrix.

Use node category, status, icon and edge relation semantically. An empty graph uses fallback text.

## 5. Interactive calculators

Canonical type: `interactive_calculator`.

The block contains:

- `calculator.calculatorId`: a registered ID supplied by Android in `clientContext.availableCalculatorIds`.
- `calculator.calculatorTitle`, nullable `description`, nullable `currencyCode`.
- `calculator.inputs[]`: `id`, `label`, `control` (`slider` or `number`), `value`, nullable `min`, `max`, `step`, nullable `unit`, `valuePrefix`, `valueSuffix`, `precision`.
- `calculator.result`: registered output `id`, `label`, nullable `unit`, `valuePrefix`, `valueSuffix`, `precision`.

### Visual treatment from Agent Lab

Render a compact dark card: title/description; each input as a label/value row with slider or numeric entry; clear green accent for sliders; divider; prominent result label and value.

On input change:
1. Update the widget's local state.
2. Validate bounds and step.
3. Call the existing local deterministic calculator engine registered for `calculatorId`.
4. Resolve the output key named in `result.id`.
5. Reformat using the supplied prefix/suffix/precision and currency context.

Do not evaluate a model formula, JavaScript, HTML, expression string or arbitrary code. Never implement generic `eval`. If the calculator ID or input/output keys are not in the Android registry, show `fallbackText` or offer the existing `calculation_card` action. Changes are ephemeral and never write to Room/history/plans/goals unless the user separately invokes an explicit save action.

## 6. Website, download and bundle artifacts

The backend materializes these blocks before storing the assistant response. Source content is transport-only and is removed from the persisted response.

### 6.1 Website

Canonical fields:

- `id`, `type: "website"`, `title`, `fallbackText`, `description`
- `html`: self-contained entry-page HTML
- `entryFile`
- `files[]`: `path`, `mime`, `content` (companion source files for the project ZIP)
- `devices[]`: phone/tablet/desktop; `height`
- Artifact metadata: `artifactId`, `previewUrl`, `downloadUrl`, `fileCount`, `byteSize`, `downloadExpiresInSeconds`

After materialization, `html` and companion `content` values are empty; artifact metadata and file manifest remain. Do not expect source to remain embedded in chat history.

### 6.2 Single-file download

Canonical fields: `id`, `type: "download"`, `title`, `fallbackText`, `name`, `mime`, `size`, `content`, `url`, `artifactId`, `downloadUrl`, `byteSize`, `downloadExpiresInSeconds`.

After materialization `content` is empty and a temporary signed `downloadUrl` is supplied. The backend supports configured text/source MIME types. Do not claim arbitrary binary DOCX/XLSX/PDF generation unless a separate generator supports it.

### 6.3 Multi-file bundle

Canonical fields: `id`, `type: "bundle"`, `title`, `fallbackText`, `name`, `entry`, `files[]` (each `path`, `mime`, `size`, `content`), `artifactId`, `previewUrl`, `downloadUrl`, `fileCount`, `byteSize`, `downloadExpiresInSeconds`.

After materialization source contents are empty; paths/MIME/sizes remain. The backend creates an isolated HTML preview and a complete ZIP, and stores individual source files for optional per-file download.

## 7. Claude-style website preview surface

The Agent Lab HTML determines how block content is rendered; it does not define the final website-preview shell. Use the supplied Claude Website Preview screenshot for that shell.

Open the website artifact in a near-full-height preview surface while leaving the existing chat composer and surrounding agent shell unchanged.

### Header and controls

- Header: back/close control, centered filename/title, status text (e.g. `Ready · Isolated preview`), Ready/Loading/Error/Expired status indicator, overflow menu.
- Device selector: Phone / Tablet / Desktop. This must change the actual WebView viewport width, not simply scale a screenshot.
- Compact icon controls: refresh, Code, Copy.
- Preview content area: independently scrollable, rounded viewport; preserve the generated website's own styling.
- Bottom actions: Download, Full screen, Share.
- Overflow actions: Preview, Code, Publish, Copy, Download, Share. Publish must be disabled/unavailable in this phase because public publishing is not implemented.

Code opens the actual generated entry source. Because source contents are stripped from persisted chat messages, resolve the entry file using `POST /api/v1/agent/artifacts/resolve-file` with `artifactId` and `path: entryFile`; then load or display the returned signed file URL. Copy copies actual source only after a deliberate tap. Download obtains the private ZIP or single-file link. Share invokes Android's system share sheet with the actual artifact/file after resolving its link. No simulated success toasts.

### Artifact endpoints

1. `POST /api/v1/agent/artifacts/resolve`
   - Authenticated body: `{ "artifactId": "UUID" }`
   - Returns fresh `previewUrl`, `downloadUrl`, `downloadExpiresInSeconds`, `fileCount`, `byteSize`.
2. `GET /api/v1/agent/artifacts/preview?artifactId=UUID&token=...`
   - Short-lived preview capability URL; returns HTML with security headers. Preview token lifetime: 10 minutes.
3. `POST /api/v1/agent/artifacts/resolve-file`
   - Authenticated body: `{ "artifactId": "UUID", "path": "styles/site.css" }`
   - Returns file name, content type, size and a short-lived signed `downloadUrl`.

Download links last 60 minutes. If an artifact link expires, resolve it again using `artifactId`; do not ask the model to regenerate the artifact. Persist artifact ID and relative file paths, never a signed URL as permanent identity.

## 8. WebView isolation and trust

Generated HTML is untrusted. Preview must not gain access to DexCalc or device data.

- Fetch the preview HTML from `previewUrl`, then load it in a dedicated WebView with `about:blank` base URL.
- Enable JavaScript only because the generated preview may need it.
- Disable file/content access, DOM storage, database storage, geolocation, mixed content, popups, multiple windows and page permission requests.
- Never add a JavaScript bridge.
- Block network requests initiated by the generated page and block top-level navigation. Confirm before opening an external link in the system browser.
- Block page-initiated downloads. Only trusted Android toolbar/card actions may download.
- Keep the backend CSP. Do not loosen it to make remote assets load.
- Handle timeout, malformed HTML, expired URLs and WebView render-process loss with explicit states and reload/refresh actions.

## 9. Exactly-once, expiry and compatibility rules

- Render `structuredResponse` once; `assistant` is fallback only.
- Preserve `blocks[]` order.
- Do not duplicate `summaryText`.
- Use stable block IDs for Compose keys.
- Refresh expired artifact URLs without starting another AI run.
- Continue supporting old aliases/legacy blocks that the backend normalizes.
- Never break existing Stage 1/2 native renderers.

## 10. Acceptance tests

1. One response mixes prose, chart, diagram, interactive calculator, website, download and bundle blocks in order.
2. Chart inspection, multiple series, ranges, statistics, sample label and optional edit mode behave correctly.
3. Diagram overview expands; pan/zoom, node selection, edges, grouping and fit work.
4. Calculator ID/input/output allowlists are enforced; values recompute locally; unsupported IDs fall back; no exploratory value is persisted.
5. Website preview opens in the Claude-style wrapper; Phone/Tablet/Desktop changes real viewport width.
6. Code and Copy operate on actual source; Download retrieves real artifact; Share uses the system share sheet.
7. Bundle ZIP and individual file downloads work; expired links resolve again.
8. Preview page cannot fetch the network, access local files/storage, open a popup or navigate the app.
9. Cross-user artifact IDs and paths are rejected by the backend.
10. Publish is clearly unavailable; never report a successful public deployment.
11. Existing chat shell, composer, attachments, thinking UI, history/navigation and prior renderers are visually and functionally unchanged.
12. Run Android build/tests and backend contract/CI checks. Report actual results and remaining real-device checks.
