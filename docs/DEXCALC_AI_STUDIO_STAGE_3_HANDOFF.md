# DexCalc AI — New Stage 3: Websites, HTML Preview and Downloadable Artifacts

**Audience:** Google AI Studio Android builder  
**Implementation scope:** Android response rendering, preview UI, download UI and API integration only  
**Backend status:** Artifact schema, persistence, private storage migration and endpoints are in the backend repository. The database migration is already applied to the DexCalc Supabase project.

## Scope boundary

The first three original stages are complete: response foundation, rich content and interactive native cards. This is the new Stage 3 (original Stage 4).

Add only website/file artifact presentation and the Android API calls required for it. Do not redesign the chat page.

## Locked UI — must remain unchanged

- Existing composer/typing bar: dimensions, position, shape, controls, attachment menu, send/stop behaviour, keyboard behaviour and animations.
- Exact existing sync/star icon: artwork, size, colour, location, animation and timing.
- Existing history/new-chat/back navigation and conversation timeline.
- Exact Inter font family already used by assistant response content.
- Existing response block renderers and native cards.

Do not modify these elements to make room for artifact cards. Artifact cards belong inside the normal assistant response stream.

## Source of truth

Read these files before coding:
1. docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md — exact website_preview and file_artifact response fields.
2. docs/DEXCALC_AGENT_RESPONSE_V1.schema.json — strict OpenAI Structured Outputs schema.
3. docs/DEXCALC_ANDROID_BACKEND_CONTRACT_V1.md — endpoint and security contract.

Do not invent alternate field names. The current response envelope remains version "1.0"; these two block types are additive.

## 1. Website Preview Card

Render canonical block type website_preview.

After the backend materializes a website, the persisted block will look like this:

    {
      "id": "blk_website_1",
      "type": "website_preview",
      "title": "Business landing page",
      "fallbackText": "A responsive landing page is ready to preview.",
      "website": {
        "title": "Northstar Advisory",
        "description": "A polished business landing page.",
        "entryFile": "index.html",
        "files": [],
        "artifactId": "REAL_ARTIFACT_UUID",
        "fileCount": 3,
        "previewUrl": "https://dexcalculator-backend.vercel.app/api/v1/agent/artifacts/preview?artifactId=...&token=...",
        "downloadUrl": "https://...signed-storage-url...",
        "downloadExpiresInSeconds": 3600
      }
    }

Important:
- files is intentionally empty in the persisted response. The original source is in private Supabase Storage and must not be copied into chat history.
- artifactId is the persistent artifact identity. Persist this ID, not the expiring URLs.
- previewUrl is a short-lived signed endpoint URL (10 minutes).
- downloadUrl is a signed ZIP source download (60 minutes).
- The entry HTML is self-contained; CSS and JavaScript used for the preview should be inline in the entry document. The ZIP retains all project source files.

### Card layout

Use a refined, compact artifact card matching the current DexCalc assistant response style:
- Inter typography.
- Title and one-line description.
- Small metadata row: Website · N files.
- Primary action: Preview.
- Secondary action: Download source ZIP.
- Use the restrained existing response accent. Do not turn the entire card purple or use oversized display text.
- Do not show raw signed URLs or source code inside the card.

## 2. Full-screen Website Preview Sheet

Tapping Preview opens a near-full-screen sheet (approximately 90% of available height) above the current assistant conversation.

Required UI:
- Clear title in the sheet top bar.
- Close button.
- Reload action.
- WebView fills the remaining height.
- Loading progress, preview-unavailable/expired state, retry, and download fallback.
- Back/close returns to the exact previous scroll position in the chat.

### WebView security — mandatory

The preview is untrusted generated content. Implement a dedicated WebView per preview surface:
- Never reuse an authenticated WebView used for other app pages.
- Do not register addJavascriptInterface or expose any native bridge.
- Disable allowFileAccess, allowContentAccess, allowFileAccessFromFileURLs, and allowUniversalAccessFromFileURLs.
- Disable file URL access, popups, automatic new windows and JavaScript window opening.
- Keep mixed content disabled.
- Enable Safe Browsing where the Android version supports it.
- Do not inject Supabase tokens, OpenAI keys or app bearer tokens into page JavaScript, page storage or URL query parameters.
- Intercept navigation. Keep preview navigation inside the preview origin; external links must be handed to the external browser only after an explicit user action.
- Do not permit downloads initiated by arbitrary page JavaScript. The native card owns artifact downloads.

The backend preview endpoint enforces a restrictive Content Security Policy:
- Scripts: inline only; remote scripts are blocked.
- Network connections/fetch/XHR: blocked.
- Forms, objects and iframe embedding: blocked.
- Images/styles may use HTTPS or data URLs.
- X-Frame-Options: DENY, Referrer-Policy: no-referrer, and no-store caching are set.

Do not weaken these restrictions for a page that fails to render. Report incompatibility instead.

## 3. Download Source ZIP

When the user taps Download source ZIP:
1. Use the current downloadUrl if it has not expired.
2. Use Android's native download mechanism (for example DownloadManager) and show progress/success/failure.
3. Use the website title as the suggested filename where supported.
4. If expired or the URL returns an expiry response, call the authenticated resolve endpoint, update the in-memory card URLs, and retry once.
5. Do not store a signed URL as the artifact identity.

## 4. Downloadable File Card

Render canonical block type file_artifact.

Post-materialization response shape:

    {
      "id": "blk_file_1",
      "type": "file_artifact",
      "title": "Business brief",
      "fallbackText": "Your Markdown file is ready to download.",
      "file": {
        "title": "Business brief",
        "description": "A concise project brief.",
        "fileName": "business-brief.md",
        "contentType": "text/markdown",
        "content": "",
        "artifactId": "REAL_ARTIFACT_UUID",
        "downloadUrl": "https://...signed-storage-url...",
        "byteSize": 2048,
        "downloadExpiresInSeconds": 3600
      }
    }

file.content is empty after materialization because the backend stores the file privately. Render:
- File-type icon based on MIME type/extension.
- File name and description.
- Formatted file size.
- Download action.
- Clear expired-link and retry states.

Do not show a blank content preview or interpret the empty content as an empty file.

## 5. Refreshing expired links

Endpoint: POST /api/v1/agent/artifacts/resolve

Headers:
- Authorization: Bearer <current Supabase access token>
- Content-Type: application/json

Request:

    { "artifactId": "REAL_ARTIFACT_UUID" }

Response:

    {
      "ok": true,
      "artifactId": "REAL_ARTIFACT_UUID",
      "previewUrl": "https://...short-lived-preview...",
      "downloadUrl": "https://...short-lived-download...",
      "downloadExpiresInSeconds": 3600,
      "fileCount": 3,
      "byteSize": 24576
    }

For a file artifact, previewUrl is null. For a website, it is present.

Call resolve only when a link is missing/expired or the user requests a download after expiry. Keep the existing authenticated API client and current Supabase session flow. Do not ask the user to sign in again when the token can be refreshed normally.

Preview endpoint: GET /api/v1/agent/artifacts/preview?artifactId=<uuid>&token=<short-lived-token>

The preview URL is a capability URL with a 10-minute expiry. It does not require passing the Supabase JWT to WebView. Never log its token.

## 6. Error states

Handle these outcomes gracefully:
- 410 ARTIFACT_PREVIEW_EXPIRED: call resolve and reload once.
- 404 ARTIFACT_NOT_FOUND: show “This artifact is no longer available.”
- 403 ARTIFACT_PREVIEW_TOKEN_INVALID: refresh link once, then show retry.
- 404/502 from artifact resolve: show a recoverable error without losing the chat.
- Download cancelled by the user: do not show as a failure.
- Offline/network failure: retain artifact ID and offer retry when online.

Do not claim an artifact downloaded or previewed until Android confirms it.

## 7. Acceptance tests for this stage

1. Ask DexCalc to create a simple business landing page. Confirm one website_preview card appears, not duplicate code/assistant blocks.
2. Tap Preview; it opens the 90%-height sheet, displays the page and closes back to the same chat position.
3. Reload the preview.
4. Test external links and confirm they cannot silently navigate or execute inside the app.
5. Tap Download source ZIP and verify the ZIP opens and contains the source files.
6. Force an expired preview URL and confirm resolve+reload succeeds once.
7. Ask for a single Markdown/HTML file and verify file_artifact displays and downloads correctly.
8. Confirm signed URLs are not persisted as the permanent artifact identity.
9. Verify the composer, exact sync/star icon, chat navigation, Inter typography and previous Stage 1/2 renderers are unchanged.
10. Run Android unit tests and assemble debug/release builds. Report exact commands/results.

Do not implement Stage 4 as a separate release audit in this task. This stage is only artifact UI and associated API integration.
