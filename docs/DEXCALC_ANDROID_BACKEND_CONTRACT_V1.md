# DexCalc Agent Android ↔ Backend Contract v1.0

**Status:** Implementation contract for the DexCalc Android client  
**Backend:** `https://dexcalculator-backend.vercel.app`  
**Backend source branch:** `backend/agent-reliability-response-contract-v1`  
**Authentication:** Supabase user access token in `Authorization: Bearer <access_token>`

This contract is additive to the existing agent endpoints. Android must never contain `OPENAI_API_KEY`, `SUPABASE_SECRET_KEY`, or a Supabase service-role key.

## 1. New attachment workflow

### Step 1 — Reserve an upload

`POST /api/v1/agent/attachments/upload-url`

Headers:
- `Authorization: Bearer <Supabase access token>`
- `Content-Type: application/json`

Request:

```json
{
  "threadId": null,
  "fileName": "invoice.pdf",
  "contentType": "application/pdf",
  "byteSize": 248120
}
```

`threadId` may be null for a new chat. The backend creates a conversation thread in that case and returns its ID. If the chat already has a thread, pass the existing ID.

Response (201):

```json
{
  "ok": true,
  "attachmentId": "7d13a7bd-26c4-4c95-9d80-938fb8581ca1",
  "threadId": "c933a1f3-4fae-4e28-9c4c-1e8877f31da7",
  "uploadUrl": "https://<private-supabase-storage-signed-upload-url>",
  "expiresInSeconds": 7200,
  "method": "PUT",
  "headers": {
    "Content-Type": "application/pdf"
  }
}
```

The signed URL is a short-lived capability URL. Treat it as sensitive and do not log it.

### Step 2 — Upload actual bytes

Android uploads the bytes read from the selected `content://` URI directly to the returned `uploadUrl` using HTTP `PUT`. Send the exact MIME type in `Content-Type`.

Do **not** send the filename as the file body. Do **not** base64-wrap the file for this upload. Do not send the Supabase service key.

The upload URL is valid for two hours. The configured private bucket rejects disallowed MIME types and files above 50 MB.

### Step 3 — Complete and verify

`POST /api/v1/agent/attachments/complete`

Request:

```json
{
  "attachmentId": "7d13a7bd-26c4-4c95-9d80-938fb8581ca1",
  "byteSize": 248120,
  "sha256": "optional-64-character-lowercase-hex-sha256"
}
```

Response:

```json
{
  "ok": true,
  "attachment": {
    "id": "7d13a7bd-26c4-4c95-9d80-938fb8581ca1",
    "fileName": "invoice.pdf",
    "contentType": "application/pdf",
    "byteSize": 248120,
    "status": "ready"
  }
}
```

The backend checks the actual private Storage object, file size and MIME metadata. Only attachments with status `ready` can be submitted to the agent.

### Step 4 — Resolve previews in older messages (optional)

`POST /api/v1/agent/attachments/resolve`

Request:

```json
{
  "threadId": "c933a1f3-4fae-4e28-9c4c-1e8877f31da7",
  "attachmentIds": ["7d13a7bd-26c4-4c95-9d80-938fb8581ca1"]
}
```

Response:

```json
{
  "ok": true,
  "attachments": [
    {
      "id": "7d13a7bd-26c4-4c95-9d80-938fb8581ca1",
      "fileName": "invoice.pdf",
      "contentType": "application/pdf",
      "byteSize": 248120,
      "previewUrl": "https://<short-lived-private-signed-read-url>",
      "previewExpiresInSeconds": 900
    }
  ]
}
```

Use the URL only for displaying the attachment preview. Refresh it when expired. Do not persist signed URLs in conversation history; persist attachment IDs.

## 2. Start an agent run

`POST /api/v1/agent/start`

Request:

```json
{
  "prompt": "Please review this invoice and identify the total and due date.",
  "conversationId": "c933a1f3-4fae-4e28-9c4c-1e8877f31da7",
  "clientMessageId": "5b19b21e-93f9-4b42-b9dd-36c3c6c6655a",
  "attachmentIds": ["7d13a7bd-26c4-4c95-9d80-938fb8581ca1"],
  "clientContext": {
    "timezone": "Africa/Lagos",
    "defaultCurrency": "NGN",
    "locale": "en",
    "currentRoute": "ai_agent",
    "availableToolIds": ["calc.run", "plan.create", "calendar.create_reminder"],
    "availableCalculatorIds": ["compound_growth", "compound_interest"]
  }
}
```

Requirements:
- Generate one UUID `clientMessageId` for each intentional send action.
- Reuse that same UUID for network retries of the same send.
- Generate a new UUID for a new intentional send, even if its text is identical.
- Pass up to eight completed `attachmentIds`.
- The IDs must belong to the authenticated user and the supplied conversation thread.
- For an attachment-only message, `prompt` may be an empty string, but at least one attachment ID is required.

The backend enforces idempotency for `clientMessageId`. A replay returns the existing run instead of creating a second run or second OpenAI response.

## 3. Agent response envelope

A response may include legacy aliases during migration. Android must not render them all independently.

```json
{
  "ok": true,
  "threadId": "c933a1f3-4fae-4e28-9c4c-1e8877f31da7",
  "conversationId": "c933a1f3-4fae-4e28-9c4c-1e8877f31da7",
  "runId": "e0d9248a-0d23-4c1a-971c-a9b0b6d2d2f3",
  "interactionId": "resp_example",
  "status": "completed",
  "events": [],
  "pendingToolRequests": [],
  "pendingApprovals": [],
  "messages": [],
  "structuredResponse": {\n    "version": "1.0",\n    "schemaVersion": "1.0",\n    "mode": "answer",\n    "title": null,
    "summaryText": "The invoice is for ₦245,000 and is due on 1 December.",
    "blocks": [
      {
        "id": "invoice-title",
        "type": "heading",
        "text": "Invoice overview",
        "level": "1"
      },
      {
        "id": "invoice-summary",
        "type": "paragraph",
        "text": "I reviewed the uploaded invoice.",
        "tone": "normal"
      }
    ],
    "continuationSuggestions": [],\n    "continuationChips": [],
    "isPartial": false,
    "partialReason": null
  },
  "assistant": {
    "schemaVersion": "1.0",
    "summaryText": "The invoice is for ₦245,000 and is due on 1 December.",
    "blocks": [],
    "continuationSuggestions": [],
    "isPartial": false,
    "partialReason": null
  }
}
```

### Exactly-once rendering rule

The current run's assistant response is returned in `structuredResponse` and the backward-compatible `assistant` alias. These are the **same response**, not two separate messages.

The current run's assistant database row is excluded from `messages`. Therefore:
- Render one authoritative response: prefer `structuredResponse`; use `assistant` only as a fallback.
- Do not render both fields.
- Do not display `summaryText` as an extra paragraph when `blocks` is non-empty.
- For stored history messages, render each message's `structuredResponse` once.
- Merge messages by server message ID and reconcile optimistic user messages by `clientMessageId`. Never deduplicate by message text.

## 4. Status and tool lifecycle

Existing endpoints remain:
- `GET /api/v1/agent/status?runId=<uuid>`
- `POST /api/v1/agent/continue`
- `POST /api/v1/agent/approve`
- `POST /api/v1/agent/cancel`
- `GET /api/v1/agent/skills`

Tool lifecycle:
1. Backend returns `pendingToolRequests`.
2. Android validates each request against its local allowlist and risk classification.
3. Android executes the approved local tool using existing Room repositories/calculator engines/device APIs.
4. Android returns results to `/continue` with the original `runId`, `interactionId`, `toolCallId` and exact `toolId`.
5. Backend continues the same OpenAI interaction.
6. Android renders the final `structuredResponse` once.

Never claim that a local action succeeded until its Android tool result says it succeeded.

## 5. Component schema source of truth

Use these repository artifacts:
- `src/server/agent-response-contract.ts` — backend's strict OpenAI schema.
- `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json` — machine-readable JSON Schema.
- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md` — component fields, JSON examples and Compose renderer mapping.

The supported component types are:
`heading`, `paragraph`, `list`, `table`, `metrics`, `chart`, `interactive_calculator`, `calculation_card`, `plan_preview`, `schedule_preview`, `checklist`, `document_summary`, `copy_card`, `partial_result`, and `error_card`. The `interactive_calculator` block is rendered using a registered local calculator engine; Android must advertise its supported IDs in `clientContext.availableCalculatorIds`. The `AgentApprovalCard` is rendered separately from the trusted top-level `pendingApprovals[]` run state; it is intentionally excluded from model-generated response blocks.

Unknown component types must be ignored safely. Never execute HTML, JavaScript, arbitrary URLs, routes or model-generated Android tool IDs contained in response JSON.

## 6. Backend behaviour relevant to latency

Short, conversational prompts use the synchronous Responses path to avoid unnecessary background polling. Longer tool-oriented, attachment and follow-up operations use background mode and the existing status lifecycle.

Android should:
- Show the initial Thinking state immediately on submit.
- Poll only while the run status is queued/running.
- Stop polling on completed, awaiting-tool, awaiting-approval, failed or cancelled.
- Respect retryable HTTP errors and run status.
- Never start a new run just because a status poll timed out.

## 7. Error handling

Important errors:
- `INVALID_ATTACHMENT_METADATA` — required upload metadata missing.
- `ATTACHMENT_TYPE_NOT_ALLOWED` — unsupported MIME type.
- `ATTACHMENT_SIZE_INVALID` — zero, invalid or over-limit size.
- `ATTACHMENT_OBJECT_NOT_UPLOADED` — signed upload did not create the object.
- `ATTACHMENT_NOT_READY_OR_NOT_OWNED` — attachment is not ready or is not owned by the caller/thread.
- `INVALID_CLIENT_MESSAGE_ID` — send idempotency ID is not a UUID.
- `RUN_BUSY` — another tool/approval continuation is processing this run.
- `RUN_NOT_ACTIVE` — run is terminal and cannot continue.

Display a recoverable explanation and allow retry where appropriate. Never show raw signed URLs, tokens or server errors to the user.

## 10. Expanded Stage 1 and Stage 2 output support

Canonical block types: `heading`, `paragraph`, `list`, `table`, `code`, `citation`, `metrics`, `chart`, `diagram`, `options`, `draft`, `checklist`, `recipe`, `map`, `images`, `sports`, `election`, `connector`, `calculation_card`, `plan_preview`, `schedule_preview`, `document_summary`, `copy_card`, `partial_result`, `error_card`, and `interactive_calculator`.

Canonical nested data objects include `codeBlock`, `citation`, `chart`, `diagram`, `options`, `draft`, `checklist`, `recipe`, `map`, `imageGallery`, `sports`, `election`, and `connector`. Exact property definitions are in `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json` and the renderer contract.

Legacy aliases (`h`, `text`, `markdown`, `cite`, `flow`, `opts`, `check`, `imgs`, `score`, `elect`, `conn`, `plan`, `schedule`, `sched`, `partial`, `warning`, `error`) are normalized server-side to canonical block types.

Ordinary conversation remains the default. The model may mix prose, headings, lists and a useful visual/card, but it must not force components into every response.

## 11. Stage 3 artifact delivery

Generated `website_preview` and `file_artifact` response blocks are materialized by the backend before the assistant response is stored.

- The model response source is validated and written to the private `agent-artifacts` Supabase Storage bucket.
- A website artifact stores a self-contained HTML preview object and a ZIP of the complete source project.
- A single file artifact stores the requested text file.
- The assistant response stores artifact IDs and expiring URLs, not the entire generated source.
- The client refreshes expired links with authenticated `POST /api/v1/agent/artifacts/resolve`.
- Website preview loads through `GET /api/v1/agent/artifacts/preview` using a short-lived signed capability token. The response has CSP and other security headers; it does not use a native JavaScript bridge.
- The migration `20261119153000_create_private_agent_artifacts` must be applied once before artifact creation is enabled.
- No public hosting/publishing of generated websites is provided by this stage.


## 12. Canonical Stage 3 blocks and private bundle-file downloads

New Android builds should use the Agent Block Spec's canonical response block names:

- `website` — self-contained `html`, `entryFile`, optional companion `files[]`, device presets and private artifact metadata.
- `download` — a single UTF-8 file body in `content`; the backend stores it and returns a signed download link.
- `bundle` — `entry` plus `files[]` containing path, mime, size and source content; the backend creates an isolated HTML preview and a project ZIP.

Legacy `website_preview` and `file_artifact` remain accepted and are not removed from the v1 response schema.

### 12.1 Artifact materialization

The backend materializes canonical blocks before persisting the assistant response:
- Website: HTML and companion source are stored in the private bucket; the response contains an empty HTML field, a metadata-only file manifest, artifactId, previewUrl and ZIP downloadUrl.
- Download: file contents are stored privately and removed from the response; the response contains artifactId, byteSize and temporary downloadUrl.
- Bundle: source files are stored individually and as a ZIP; content is removed from the response while paths/MIME/sizes remain.

The source contents sent by the model are transport-only. They must not be duplicated into persistent chat messages after successful materialization.

### 12.2 Bundle file download endpoint

`POST /api/v1/agent/artifacts/resolve-file`

Headers: `Authorization: Bearer <Supabase user access token>`

Request:
```json
{
  "artifactId": "UUID",
  "path": "styles/site.css"
}
```

Response:
```json
{
  "ok": true,
  "artifactId": "UUID",
  "path": "styles/site.css",
  "fileName": "site.css",
  "contentType": "text/css",
  "byteSize": 1240,
  "downloadUrl": "https://<short-lived-private-storage-url>",
  "expiresInSeconds": 3600
}
```

The endpoint checks authenticated ownership of both the parent artifact and requested relative path. Persist artifactId + relative path, never a signed URL. The client requests a fresh URL when needed.

### 12.3 Storage migration

Apply in this order:
1. `20261119140016_create_private_agent_artifacts.sql` (existing base artifact table and private bucket).
2. `20261122191620_expand_agent_artifact_files.sql` (10 MiB project-source limit and `agent_artifact_files` metadata table).

The second migration is additive. It does not recreate or delete existing artifact objects or user data.

### 12.4 Chart and diagram v2

The current response schema already includes:
- Chart interaction controls, range options, multiple numeric series, lineStyle, point markers and area fill.
- Diagram groups, node categories/status/description, directed edges, semantic relations, layout direction/spacing, pan/zoom and minimap.

Use the examples and acceptance criteria in `docs/DEXCALC_AI_STUDIO_VISUALS_AND_PREVIEW_V2.md`. Statistics such as High, Low, Average and Change are derived by Android from the visible numeric series, not invented by the model.


## 9. Current account-wide conversation sync (canonical server source)

The signed-in account's non-incognito conversations are discoverable on every device. Android must call the existing status endpoint after session restoration/sign-in, when opening History, when opening a thread, on foreground resume, and after network reconnection. Local storage is a cache, not the only source of truth.

### List conversations

`GET /api/v1/agent/status?threads=1&limit=50`

Older pages use both cursor values returned by the previous page:

`GET /api/v1/agent/status?threads=1&limit=50&beforeUpdatedAt=<nextCursor.updatedAt>&beforeId=<nextCursor.id>`

Success shape:

```json
{
  "ok": true,
  "mode": "thread_list",
  "threads": [
    { "id": "thread-uuid", "title": "Savings plan", "createdAt": "2026-11-27T10:00:00Z", "updatedAt": "2026-11-27T10:05:00Z" }
  ],
  "hasMore": false,
  "nextCursor": null,
  "serverTime": "2026-11-27T10:05:00Z"
}
```

### Load a conversation's message history

`GET /api/v1/agent/status?threadId=<thread-uuid>&limit=50`

Older pages use both cursor values:

`GET /api/v1/agent/status?threadId=<thread-uuid>&limit=50&beforeCreatedAt=<nextCursor.createdAt>&beforeId=<nextCursor.id>`

Success shape:

```json
{
  "ok": true,
  "mode": "thread_history",
  "thread": { "id": "thread-uuid", "title": "Savings plan", "createdAt": "2026-11-27T10:00:00Z", "updatedAt": "2026-11-27T10:05:00Z" },
  "threadId": "thread-uuid",
  "messages": [
    {
      "id": "message-uuid",
      "messageId": "message-uuid",
      "clientMessageId": "client-message-uuid",
      "runId": "run-uuid",
      "role": "assistant",
      "content": "",
      "attachments": [],
      "createdAt": 1795779600000,
      "structuredResponse": { "version": "1.0", "schemaVersion": "1.0", "summaryText": "Saved response", "blocks": [] },
      "feedback": null,
      "feedbackReason": null
    }
  ],
  "hasMore": false,
  "nextCursor": null,
  "activeRuns": [],
  "serverTime": "2026-11-27T10:05:00Z"
}
```

Implementation invariants:

- Send the current Supabase **user access token** on both requests. The server scopes rows to that account and excludes incognito threads from cross-device discovery.
- Key cached threads and messages by authenticated account ID. Never reuse another account's cached conversations after an account switch.
- Upsert messages by `messageId`; reconcile optimistic user messages by `clientMessageId`. Never deduplicate by message text.
- Render each history message's `structuredResponse` once. The current live run response is supplied separately in the run envelope; do not append it again from the history array.
- Keep ordering chronological inside a thread (createdAt ascending, then stable ID). The thread list is most recently updated first.
- Load older messages through `nextCursor`. Do not fetch the entire history on every scroll.
- Recover each `activeRuns[]` item by its `runId` and owning `threadId`. A late poll must update only that thread's cache, never the conversation currently visible if it has changed.
- Incognito threads remain local to their current session and must not be pushed into account-wide history.

## 10. Rich prose, copy cards and existing Library document references

The updated base response schema adds `document_reference`. Its `document` object contains only metadata and an exact Library resource identity. It never contains a signed URL or source file contents.

When opening a reference:

- Uploaded files: `GET /api/v1/agent/status?resource=upload&uploadId=<resourceId>`; use the fresh `upload.url` / `upload.thumbUrl` returned by the server.
- Generated artifacts: `POST /api/v1/agent/artifacts/resolve` with `{ "artifactId": "<resourceId>" }`; use its fresh private links.

Do not persist signed URLs in messages or Room. Resolve again when a link expires. The app may show a compact reference card in the message and open a preview sheet on tap.
