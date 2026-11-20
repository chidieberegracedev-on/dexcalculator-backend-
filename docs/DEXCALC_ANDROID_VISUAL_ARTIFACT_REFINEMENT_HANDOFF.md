# DexCalc Android — Visual & Website Preview Refinement Handoff v1.0

**Scope:** Improve the existing chart renderer, diagram renderer and website preview surface. This is an additive UI refinement, not a redesign or rewrite.

## Locked elements — do not modify

- Existing full-screen AI chat shell and conversation timeline.
- Composer/typing panel, attachment behaviour, keyboard handling and send/stop controls.
- Exact existing sparkle/star thinking icon, shimmer, position, size and animation.
- Back/history/new-chat actions and their navigation.
- Existing bundled Inter typography.
- Existing Stage 1/2 native renderers and cards.
- Existing API routes, Supabase auth, artifact persistence, artifact IDs and backend response envelope.

New visual components must be rendered inside the existing assistant response stream or their own temporary overlay sheet. Closing a sheet returns to the exact prior chat scroll position.

## Canonical contracts

Use:
- `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json`
- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md`
- `docs/DEXCALC_AGENT_ARTIFACTS_WEB_PREVIEW_V1.md` (or the current artifact contract doc if named differently)

The API's canonical block types remain `chart`, `diagram`, `website_preview` and `file_artifact`. Do not rename the website/file blocks to the conceptual names `website`, `download` or `bundle` in Android's wire models. The backend materializes website source into private storage and returns `artifactId` plus expiring preview/download URLs.

## 1. Enhanced chart renderer

### Data contract

Keep the current chart data fields and add:
- `lineStyle`: straight, smooth or step.
- `showPointMarkers`, `showAreaFill`.
- `interaction.inspectable`
- `interaction.showStatistics`
- `interaction.showRangeSelector`
- `interaction.allowDataEditing`
- `interaction.rangeOptions[]`: 1M, 3M, 6M, 12M, ALL.
- `interaction.defaultRange`.

A chart can have multiple data series. Each point carries its original numeric value and display label. Keep numeric data numeric; do not parse formatted currency strings to draw the graph.

### Visual and interaction behaviour

- Match the Agent Lab prototype's dark surface language: #0E0E0F background, #1B1B1D card, restrained grey axes/labels, one clear green (#22E07A) series accent, white selected-point marker.
- Smooth curved line for trend charts when `lineStyle=smooth`; step/straight paths for those modes.
- Optional subtle gradient fill below a primary line when `showAreaFill=true`.
- Point inspection: dragging/tapping across the chart selects the nearest point, displays its label/date and formatted value, and moves a white focus marker/vertical guide. Restore the latest point on touch release.
- Range selector: show 3M/6M/12M/ALL only when the payload provides enough ordered points. Selecting a range changes the visible window without deleting or modifying source points.
- Statistics: compute High, Low, Average and Change from the currently selected visible range and actual numbers. Never trust model-authored derived stats.
- Multiple series: allow legend toggling; keep series colours restrained and consistent. Do not render all series as green.
- Edit data: show only when `allowDataEditing=true`. Use numeric inputs in an expandable editor/sheet. Edits change the chart's local display dataset only. Add a clear label such as “Exploratory values — original calculation unchanged”. Never write chart edits to Room, saved calculations, plans or backend financial records.
- Responsive: chart labels must remain legible on a narrow phone. Avoid clipped axis labels, overlapping month labels and zero-range division errors. Handle one point, all-equal values, negative values and empty/invalid data gracefully.

Use a reusable native Compose Canvas/custom renderer, not a static screenshot or WebView chart. Keep hit-testing and scrolling coordinated so vertical chat scrolling still works when the chart is not actively being inspected.

## 2. Enhanced diagram renderer

### Data contract

Keep existing `diagram.label`, `highlight`, `isSample`, `nodes[{id,text}]` and `edges[{from,to,label}]`. Use the additive v1 fields:
- `layout{direction,spacing,allowPanZoom,showMiniMap}`
- `groups[{id,label,description,tone,nodeIds[]}] `
- Node metadata: `description`, `groupId`, `category`, `status`, `x`, `y`, `icon`.
- Edge metadata: `directed`, `relation`, `status`.

Coordinates are normalized from 0 to 1000. When x/y are null, Android computes a readable auto-layout based on direction, category, groups and graph connections. Do not assume that diagrams are always a single row or a four-step chain.

### Compact card

- Show a useful miniature overview of the actual graph, with visible nodes and directional connectors.
- Show a meaningful title and a short explanation.
- Include an Expand action.
- Avoid shrinking the whole graph into unreadable tiny text; the preview may show a simplified but recognisable graph.

### Expanded canvas sheet

- Near-full-screen sheet (about 90% height) with clear title and Close.
- Canvas occupies most of the sheet.
- Distinct node shapes or restrained node treatments based on category.
- Directional arrows with readable edge labels where supplied.
- Groups render as subtle swimlanes/sections, not opaque card piles.
- Node status shows active/completed/warning/failed using restrained semantic accents.
- Tap a node to show its description and incoming/outgoing connections in a stable detail area; selected node and adjacent edges highlight.
- Fit, zoom in/out and pan. Support pinch zoom and one-finger pan; do not confuse tap with drag.
- Show a minimap only when useful (typically larger graphs).
- Provide Reset/Fit-to-content and retain selected node when details are open.
- Graph must support flowcharts, decision trees, business processes, financial workflows and system architecture—not only the Agent Lab example.

Use native Compose Canvas/paths or a custom native layout. Avoid an SVG with fuzzy text or four generic buttons joined by lines.

## 3. Website preview — improve the existing implementation

The backend already owns website artifact persistence and these routes:
- Preview capability: `GET /api/v1/agent/artifacts/preview?artifactId=...&token=...`
- Refresh links: `POST /api/v1/agent/artifacts/resolve` with `{ "artifactId": "..." }`
- Website source ZIP: expiring `downloadUrl` from the website block or resolve response.
- Single file download: expiring `downloadUrl` from `file_artifact`.

Use persistent `artifactId` as identity. Do not persist signed URLs; they expire. Use the existing authenticated AgentApiClient for resolve. Preview capability URL is opened directly and must never be logged or copied into app-visible text.

### Website artifact card in the chat

- Compact card: title, one-line description, Website · N files metadata.
- Primary Preview action.
- Secondary Download source ZIP action.
- For `file_artifact`, show appropriate file icon, filename, MIME/extension, formatted size and Download.
- Do not expose raw URLs, full source content or blank post-materialization content.
- Keep the card inside the assistant response stream.

### Preview sheet layout

- Open from the website card as a near-full-screen bottom sheet (target 90–92% of available height).
- Header row at the top: close/back, website title, concise state indicator (Loading/Ready/Blocked/Error).
- Toolbar directly below the header: responsive device selector (Phone/Tablet/Desktop), Reload, View source and Copy code. Do not bury operational controls below the web content.
- Preview viewport fills all remaining height. The preview is the visual focus.
- A small bottom action area may contain Download source ZIP and Share only when needed; do not let controls consume the viewport.
- Full-screen mode expands the same isolated preview surface without opening a separate browser.
- Loading, Ready, Blocked, Expired and Error states must be explicit. Expired preview calls resolve and retries once. Retry must not lose the chat.

### Isolated WebView security

Treat model-generated HTML as untrusted:
- Use a dedicated WebView instance for the preview; never reuse authenticated app content WebViews.
- No addJavascriptInterface, no postMessage bridge to native Android, and no Supabase/OpenAI/session credentials in the document, storage or URL.
- JavaScript may be enabled only because the preview requires interactive page behaviour. Disable file access, content access, file-URL cross access, DOM storage, popups, automatic windows, geolocation, camera/microphone, mixed content and automatic downloads.
- Intercept requests/navigation and block external network requests in line with the backend's preview CSP. External links must require an explicit user action and open externally; never silently navigate the embedded preview.
- Use the backend capability URL for preview. Do not load source HTML under the authenticated API origin or append the Supabase JWT to the WebView URL.
- Clear preview history/state when the sheet closes; release/destroy WebView when appropriate.
- Never weaken sandbox restrictions to make a broken generated page work. Show an honest blocked/error state and retain the download fallback.

Android platform guidance:
- https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges
- https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion
- https://developer.android.com/develop/ui/views/layout/webapps/webview

### Real downloads

- Download only from a user tap.
- Use DownloadManager or MediaStore with a clear filename and MIME type.
- Show progress and confirm only after the system confirms successful saving.
- If a signed link expired, call resolve once and retry once.
- Cancellation is not failure. Offline/error states retain artifactId and offer retry.
- For websites, download the source ZIP. For file_artifact, download the single requested file.

## 4. Acceptance tests

### Chart
1. 12 monthly real/sample points with 3M/6M/12M ranges.
2. Touch inspection and selected point update.
3. Correct high/low/average/change calculations.
4. Multiple series and legend toggling.
5. Editable chart values only when explicitly allowed; original financial records remain unchanged.
6. One point, all-equal values, negative values, very large values and missing data do not crash.

### Diagram
1. 3–5 node process, 10–15 node architecture and grouped decision tree.
2. Labels and arrowheads remain legible.
3. Auto-layout when x/y are null; explicit positions honoured when provided.
4. Tap node, show description and connected nodes, highlight adjacent edges.
5. Pan, pinch zoom, Fit and minimap; tapping must not accidentally pan.
6. Long labels and multiple incoming/outgoing edges do not overlap or disappear.

### Website/file
1. Ask DexCalc to generate a business landing page; one website_preview card appears.
2. Preview opens in a 90–92% sheet with top toolbar; close restores exact chat scroll.
3. Test page JavaScript interactivity while confirming no network/file/native bridge access.
4. Device switching changes viewport dimensions without mutating source.
5. Reload, source, copy and real ZIP download work.
6. Expired link triggers resolve and one retry.
7. file_artifact downloads its actual bytes and has correct filename/MIME/size.
8. Unauthenticated/cross-user artifact access is rejected by existing backend auth/ownership checks.

### Protected UI and regression
- Confirm composer, star/sync thinking icon and animation, history/navigation, Inter typography and Stage 1/2 cards are pixel/behaviour unchanged.
- Run all Android unit/Robolectric tests, connected device tests where available, and debug/release builds.
- Report exact test command results. Do not claim an action succeeded from a mock or preview-only fixture.
