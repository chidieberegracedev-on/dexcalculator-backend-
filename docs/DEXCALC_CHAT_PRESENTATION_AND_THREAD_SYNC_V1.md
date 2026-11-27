# DexCalc Agent — Rich Prose, Document References and Cross-Device Threads (Android Part C)

**Scope:** update the existing Kotlin/Jetpack Compose agent; do not recreate Agent Lab V3 or redesign the screen. Keep current response cards, approval flow, tool execution, themes, composer, upload flow and existing message actions.

## 1. Rich conversational text (Gemini-inspired)

- Use a readable 17sp Inter body style with approximately 1.55–1.6 line height, clear paragraph separation and natural vertical rhythm.
- Support inline Markdown: **bold**, *italic*, `inline code`, safe HTTPS links, and optional ~~strikethrough~~.
- Support block-like Markdown inside paragraph blocks: `#`, `##`, `###` headings; `-` / `*` bullets; and `1.` / `1)` numbered steps. Render these as unboxed editorial text, not a large rounded List card. Support indented continuation/sub-bullet lines.
- Preserve single line breaks. Treat blank lines as paragraph spacing. Avoid swallowing blank lines or showing literal Markdown markers.
- Parse block lines deterministically, then use the existing inline parser on each text run so bold and inline code work inside bullets and headings.
- Do not infer links from arbitrary text. Keep the existing strict HTTPS validation and sanitize unsafe protocols.
- Keep the existing `heading` renderer unboxed. Existing `list` block cards remain available for special structured items (nested details, status, checklist/action collections), but ordinary conversational lists should be rendered from Markdown in paragraph text.

The backend may interleave `heading`, `paragraph`, `copy_card`, `code`, `table`, and special cards in the natural order of the answer. It puts ordinary bullet/numbered lists in Markdown paragraph text and reserves the `list` block for special structured collections. Do not flatten the ordered block sequence.

## 2. Copyable content cards

Use existing `copy_card` blocks for output the user is likely to reuse: stories, emails, letters, bios, captions, scripts and templates.

- Add a restrained warm-neutral/bronze-tinted surface that fits the current dark and light DexCalc themes; do not change the rest of the chat styling.
- Show a small uppercase content label such as STORY, EMAIL, BIO, CAPTION, TEMPLATE or MARKDOWN, with a clear Copy action.
- Render `plain_text` and `markdown` content in Inter, not monospace. The markdown variant must use the rich-text parser.
- Copy the actual `copy.text` payload, not the rendered label or card metadata. Show Copied feedback.
- Do not place ordinary answers inside copy cards.
- Keep `code` blocks separate. A code card should display its language (Kotlin, TypeScript, Python, JSON, SQL, HTML, CSS, Bash, etc.), syntax highlighting with theme-aware token colours, horizontal scrolling, selection and a working Copy action. Never execute generated code.

## 3. Existing Library document reference card

Add a renderer for the backend's new `document_reference` block. Its payload is documented in `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md`.

The block provides:
- `document.resourceType`: `uploaded_file` or `generated_artifact`
- `document.resourceId`: exact UUID from the backend Library tool
- verified title, description, fileName, contentType, byteSize, optional pageCount, sourceThreadTitle and summary.

### Card and preview behaviour
- Render a compact inline file-reference card in the assistant message, not a full download/build card.
- Show type icon, filename/title, MIME/extension, size and source conversation where available.
- Tapping opens a rounded bottom-sheet preview (initially around 60–70% screen height, draggable toward full screen). Include a clear title, close control and an Open/Download action where applicable.
- Do not embed signed URLs in the response or persist them. Resolve a fresh one at tap time:
  - Uploaded file: `GET /api/v1/agent/status?resource=upload&uploadId=<resourceId>`; read `upload.url` and `upload.thumbUrl`.
  - Generated artifact: `POST /api/v1/agent/artifacts/resolve` with `{ "artifactId": resourceId }`.
- PDF: download to a private cache file and preview with Android PdfRenderer inside the sheet; support page navigation/scroll and cleanup temporary files when safe.
- Image: show a contained preview with zoom/lightbox.
- Plain text/Markdown/CSV/JSON: show a safely escaped, selectable preview; JSON/code can use the code renderer.
- Office or unsupported binary formats: show metadata and offer secure download/open with FileProvider and temporary read permission. Never load an untrusted file as an HTML WebView.
- Refresh expired signed URLs using the same resolve endpoint. Handle 404/deleted items with a clear “This file is no longer available” state.
- The card is a pointer, not a re-upload. Never upload the file again merely to preview it.

## 4. Cross-device account conversation synchronization

The backend already exposes these account-scoped endpoints; Android must make them the source of truth and keep local data as a cache.

### Conversation list
`GET /api/v1/agent/status?threads=1&limit=50`

Older pages:
`GET /api/v1/agent/status?threads=1&limit=50&beforeUpdatedAt=<cursor.updatedAt>&beforeId=<cursor.id>`

Response: `threads[]` with `id`, `title`, `createdAt`, `updatedAt`, plus `hasMore` and `nextCursor`.

### Thread history
`GET /api/v1/agent/status?threadId=<threadId>&limit=50`

Older pages:
`GET /api/v1/agent/status?threadId=<threadId>&limit=50&beforeCreatedAt=<cursor.createdAt>&beforeId=<cursor.id>`

Response: `messages[]` with stable `id/messageId`, `clientMessageId`, `runId`, `role`, `content`, `attachments`, `createdAt`, `structuredResponse`, and feedback metadata; includes `activeRuns[]`.

### Required sync lifecycle
1. Restore the Supabase session, determine the authenticated user ID, then fetch the first server thread-list page.
2. Trigger a refresh when the History view opens, the app returns to foreground, the account changes, and connectivity returns.
3. On thread selection, fetch the exact server history for that thread before presenting the refreshed view; keep a local cache for offline use.
4. Use cursor pagination for older messages and older threads. Do not load unbounded histories.
5. Use an account-scoped Room/cache key. Clear or switch active in-memory state on sign-out/account change; never leak another account's threads.
6. Do not sync incognito threads to the account list. Keep their existing local-only behaviour.
7. When the device sends a message, retain its stable `clientMessageId`. Reconcile optimistic user bubbles by that ID; reconcile assistant replies by `messageId` and in-flight placeholders by `runId`.
8. Sort a thread by `createdAt ASC`, then ID as tie-breaker. Sort the thread list by latest `updatedAt DESC`.
9. Recover active runs with the returned `activeRuns[]`; every poll owns an immutable `threadId`. A delayed response from Thread A must never append to the currently visible Thread B.
10. A completed live response already returned by the current run envelope must not be appended again from the thread history payload.

All requests use the current Supabase user access token in `Authorization: Bearer <access_token>`. Do not use anon keys as user authorization.

## 5. Jump-to-latest control

- Show a floating circular semi-transparent arrow button near the lower-right of the message feed when the user scrolls away from the latest message.
- Hide it when the list is already at the bottom.
- Tapping it animates to the latest message, including while an answer is streaming.
- Keep it above the composer and respect keyboard/inset layout. Do not cover response action icons or attachment previews.
- Use the existing scroll state and stable LazyColumn item keys; do not add a second competing scroll container.

## 6. User message bubble sizing and expansion

- Right-align user bubbles and set max width to about 60% of the available chat content width (not 80–90%).
- Keep short messages naturally sized.
- For messages that exceed about 10 rendered lines, initially show a 10-line preview and a small expand/collapse control.
- Expansion reveals the original full message; never truncate or mutate persisted content.
- Key expansion state by message ID so recomposition, thread switching and refresh cannot transfer expansion state to a different message.
- Preserve accessible touch targets, selectable text and current theme.

## 7. Keep existing UI and functionality intact

Do not redesign the top bar, composer, plus sheet, bottom navigation, chat background, assistant action row, calculator/render cards, tool approvals, thought timeline or upload flow. This task adds rich text, the document-reference renderer, account sync and the two small chat navigation/bubble behaviours.

## 8. Required regression tests

### Rich text
- One response with intro paragraph, H2, blank-line paragraphs, bold/italic/inline code, three Markdown bullets, a numbered list and a safe HTTPS link.
- Ensure it renders unboxed, preserves line breaks and does not fall back to a List card.
- Verify malformed/unclosed Markdown markers remain safe literal text.

### Copy and code
- A multi-paragraph story in `copy_card` markdown renders as readable Inter text; Copy returns exact Markdown text.
- JSON and TypeScript code blocks show a language label and syntax colours; Copy returns exact source; no code execution path exists.

### Document reference
- Reference one existing uploaded PDF and one generated artifact. Verify exact IDs are resolved to fresh signed links only on tap.
- Check expired/deleted/unauthorized references and unsupported Office preview fallbacks.
- Confirm no file bytes or signed URL appear in the response payload or persisted message metadata.

### Threads
- Account A signs in on Device 1, creates two conversations, signs into Device 2 and sees both.
- Open a thread on Device 2, send a new message, then verify Device 1 sees the update after refresh.
- Switch accounts and verify no cross-account cache leakage.
- Incognito thread is absent from cross-device account history.
- Older-page cursors do not duplicate or reorder messages.
- Delayed polling from Thread A does not mutate Thread B.
- Repeated completed polling produces one assistant message by messageId.

### Small chat interactions
- Scroll up: jump-to-latest appears and works. At bottom: it hides.
- Long user message: bubble is at most ~60% width, starts collapsed after 10 lines, expands/collapses correctly.

Run existing Android tests, new renderer/parser tests, repository/API tests, and a clean APK build. Then verify on two real signed-in devices. Report actual files changed, tests passed, APK result and live two-device checks. Do not report completion based only on compilation or mocks.
