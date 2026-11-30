# DexCalc Agent API — v1 contract

This is the integration contract between the Android app and the Vercel backend. Keep it additive and versioned. Do not change response shapes without updating Android DTOs and this document together.

## Base URL and authentication

- Base URL comes from Android build configuration, e.g. `DEXCALC_API_BASE_URL`.
- All agent endpoints require `Authorization: Bearer <Supabase user access token>`.
- The Supabase publishable key is an app identifier, not user authentication.
- The backend verifies the token with Supabase Auth on every request.
- Never send OpenAI API keys or Supabase server secret keys from Android.

## Common conventions

- JSON request/response bodies, UTF-8.
- UUID strings for thread, run and approval IDs.
- UTC ISO-8601 timestamps.
- Errors:
  ```json
  {
    "ok": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "A short user-safe explanation",
      "requestId": "..."
    }
  }
  ```
- A successful action returns actual persisted state or actual tool execution requests. Never return a fabricated success.

## GET /api/health

No user token required. Returns service readiness with Android DTO fields `status`, `region`, `version` and millisecond epoch `timestamp`. Must not reveal secrets or secret values.

## GET /api/v1/agent/skills

Returns the app-owned skill catalog available to the current user.

Response:
```json
{
  "ok": true,
  "skills": [
    {
      "id": "financial-planning",
      "name": "Financial Planning",
      "description": "Help organize a financial goal into an actionable plan.",
      "version": "1.0.0"
    }
  ]
}
```

Skill metadata is descriptive. Skill content never grants permissions or executes scripts.

## POST /api/v1/agent/start

Starts a user turn.

Request:
```json
{
  "conversationId": null,
  "prompt": "Create a plan to save 500000 naira in six months",
  "clientContext": {
    "timezone": "Africa/Lagos",
    "currency": "NGN",
    "locale": "en-NG",
    "appVersion": "1.0.0",
    "defaultCurrency": "NGN",
    "selectedTaxCountry": "Nigeria",
    "currentRoute": "home",
    "availableToolIds": ["app.navigate", "calc.run", "plan.create"]
  },
  "deviceCapabilities": [
    "calc.run",
    "plan.list",
    "plan.create",
    "calendar.list_upcoming",
    "calendar.create_task"
  ]
}
```

Response (illustrative):
```json
{
  "ok": true,
  "threadId": "uuid",
  "conversationId": "uuid",
  "runId": "uuid",
  "interactionId": "openai-response-id",
  "status": "awaiting_tool",
  "events": [
    {
      "type": "planning",
      "label": "Preparing your savings plan"
    }
  ],
  "assistant": null,
  "toolRequests": [
    {
      "toolCallId": "call-id",
      "name": "plan.create",
      "arguments": {
        "title": "Save ₦500,000 in six months"
      }
    }
  ],
  "approval": null
}
```

The backend returns both `toolRequests` and the Android DTO alias `pendingToolRequests`. Each request includes `toolCallId` and `requestId` aliases plus the registry risk class. Android must still validate every requested tool name and argument against its local allowlist before execution. Unsupported tools must be rejected safely.
- Destructive tool results are rejected by `/continue` until the matching approval ID is supplied through the approval flow.

## POST /api/v1/agent/continue

Returns one or more Android-local tool results to the model and continues the same run.

The Android DTO permits a nullable `interactionId`; when supplied, the backend verifies it matches the pending interaction. A non-empty `toolResults` array is required to continue.

Request:
```json
{
  "runId": "uuid",
  "interactionId": "openai-response-id",
  "toolResults": [
    {
      "toolCallId": "call-id",
      "name": "plan.create",
      "ok": true,
      "output": {
        "planId": "local-room-id",
        "title": "Save ₦500,000 in six months"
      }
    }
  ]
}
```

Response uses Android's `AgentRun` DTO fields: `runId`, `status`, `interactionId`, `events`, `pendingToolRequests`, `pendingApprovals`, `messages`, and `structuredResponse`. Legacy aliases remain additive during migration.

Do not mark a tool as completed until Android reports the real result.

## POST /api/v1/agent/approve

Confirms or rejects an operation that the backend has explicitly marked as requiring approval.

Request:
```json
{
  "runId": "uuid",
  "approvalId": "uuid",
  "approved": true,
  "toolResult": null,
  "userNote": null
}
```

Response returns the updated run envelope. Destructive operations must never proceed without an explicit approval result.

## POST /api/v1/agent/cancel

Request:
```json
{
  "runId": "uuid"
}
```

Cancels a run when possible and persists the terminal status. A cancelled run must not continue issuing new Android tool requests.

## GET /api/v1/agent/status?runId=<uuid>

Returns persisted run status, recent events, any pending local tool request or approval, the OpenAI Responses API response ID (`interactionId`) needed for continuation, and the final response when complete. Responses include `threadId` and the Android DTO alias `conversationId`. Android can use this endpoint after process recreation or network reconnection.

## Structured assistant response

The final assistant payload uses typed blocks rather than model-authored HTML or executable code. Initial supported block kinds:

- `text`, `heading`, `list`, `table`
- `metric`, `chart`
- `calculation_card`, `plan_preview`, `schedule_preview`, `checklist`
- `copy_card`, `source_card`, `action_buttons`, `continuation_chips`
- `approval_card`, `error`

All action buttons must reference Android-owned allowlisted action IDs. Never accept arbitrary Android intents, SQL, shell commands, JavaScript, or executable HTML from the model.

## Device-local vs server-side responsibilities

Android executes:
- Room reads/writes for plans, checklists, calculations, history, saved calculations, calendar entries and reminders.
- Existing calculator engines.
- Navigation, settings/theme changes and UI-only actions.
- AlarmManager, notification permission/channel, widget and other Android OS interactions.
- Any action that needs the live device or its permissions.

Vercel executes:
- JWT verification and request authorization.
- OpenAI API calls and interaction continuation.
- Agent run orchestration, usage controls and server-side skill retrieval.
- Cloud thread/run/message/event persistence.
- Input validation, policy enforcement and audit metadata.

Supabase stores agent cloud infrastructure only in v1. Do not migrate the app's complete financial Room database to Postgres.

## Status and event names

Use only actual persisted or received events:
`planning`, `skill_loaded`, `tool_started`, `tool_completed`, `awaiting_approval`, `assistant_delta`, `completed`, `failed`, `cancelled`.

Never expose internal model reasoning. Display only concise action labels and observable tool progress.


## Conversation history and message ordering — AI Chat Spec v1.2

The server is the source of message order. Android must persist the server-provided `seq` and query its local database ordered by `seq ASC`; timestamps are display-only.

Every new turn creates one user row and one assistant placeholder row in the same run-start transaction. The placeholder has `status: "running"`; completion updates this row by its `assistantMessageId` and `runId`. It must not append a second assistant row for tool continuation.

### POST /api/v1/agent/start

Every new user submission must include a client-generated UUID `clientMessageId`. Reuse that exact ID only when retrying the same submission. A new intentional message requires a new UUID.

The response includes these reconciliation fields for both new runs and idempotent replays:

```json
{
  "threadId": "uuid",
  "runId": "uuid",
  "clientMessageId": "uuid",
  "userMessageId": "uuid",
  "userSeq": 41,
  "assistantMessageId": "uuid",
  "assistantSeq": 42,
  "assistantMessageStatus": "running"
}
```

The synchronous response may already contain a completed assistant response; in that case the same `assistantMessageId` and `assistantSeq` refer to the now-completed row. Legacy `messageId` remains an alias for `assistantMessageId`.

A second active run for the same thread is rejected with HTTP `409` and error code `RUN_IN_PROGRESS`. A repeated `clientMessageId` with different thread/message/attachment content is rejected with HTTP `409` and `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST`. A new submission without `clientMessageId` (or the legacy `Idempotency-Key` header) is rejected with HTTP `400` and `CLIENT_MESSAGE_ID_REQUIRED`.

### GET /api/v1/agent/status?mode=threads

Returns the account's non-incognito, non-deleted thread list, newest activity first. The default and maximum page size for this Android screen is 30. Each row includes `id`, `title`, `createdAt`, `updatedAt` and `lastMessageAt`. Pagination uses `beforeUpdatedAt` and `beforeId` from the previous response's `nextCursor`.

### GET /api/v1/agent/status?mode=messages&threadId={uuid}&afterSeq={integer}&limit=100

Returns visible user and assistant messages for the specified thread with `seq > afterSeq`, ordered by `seq ASC`. `afterSeq` defaults to 0 and `limit` is 1–100. Each message includes `messageId`/ `id`, `seq`, `clientMessageId`, `runId`, `role`, `status`, `content`, `attachments`, `createdAt`, and `structuredResponse` where applicable.

The response includes `hasMore` and `nextAfterSeq`. On thread open, load local Room rows first, then request messages after the last locally confirmed `seq`; merge by `messageId`, reconcile optimistic user rows by `clientMessageId`, and render by `seq`. The assistant placeholder is a real row and must be updated in place by ID.

### Rename, delete and search

- Rename: `POST /api/v1/agent/status` with `{"action":"rename_thread","threadId":"uuid","title":"New title"}`.
- Soft delete: `DELETE /api/v1/agent/status?threadId={uuid}`, or `POST /api/v1/agent/status` with `{"action":"delete_thread","threadId":"uuid","confirm":true}`. The UI must confirm before calling; the backend sets `deleted_at` and does not hard-delete the thread.
- Search: `GET /api/v1/agent/status?mode=search&q={url-encoded-query}`. Search matches thread titles and visible user/assistant message content; queries must contain at least two characters.

The older timestamp-cursor thread-history response remains for compatibility. New Android history synchronization should use `mode=messages&afterSeq`.

## Original image preservation — AI Chat Spec v1.2

Android uploads the original image bytes to the existing attachment or upload-library flow. Any display thumbnail is a separate upload and must never be substituted as the AI input. The backend model input is signed from the stored original object. Library and thread attachment metadata now includes `width` and `height` parsed from the original bytes (with EXIF orientation accounted for); the attachment manifest carries those dimensions.

For message previews, `previewUrl` is the original image and `thumbUrl` is only a separate display thumbnail. `thumbUrl` can be null. When it is null, Android should render `previewUrl` in an aspect-ratio-preserving fit container rather than crop it. Full-screen zoom should always open the original `previewUrl`.

## Cited phrases — AI Chat Spec v1.2

When the assistant uses a source, it links only the cited phrase (3–8 words) as Markdown. The linked URL must be HTTPS and must appear in a citation block in that same response. The backend strips invalid, unlisted, non-HTTPS or overlong links to plain text. Android renders surviving inline links using brand green and an underline; tapping should open the source sheet rather than silently opening the URL.


## Typed generated-file artifacts — AI Chat Spec v1.2 Phase 2

A canonical `download` block must include both `format` and `sourceFormat`. The model supplies UTF-8 source text in `content`; the backend converts the source, stores the binary privately, and retains the exact source in `agent_artifacts.source_content`.

| Output format | Source format | Output MIME | Preview kind |
| --- | --- | --- | --- |
| `md` | `markdown` | `text/markdown` | `markdown` |
| `txt` | `plain` | `text/plain` | `text` |
| `csv` | `csv` | `text/csv` | `table` |
| `json` | `json` | `application/json` | `code` |
| `html` | `html` | `text/html` | `code` (source only; never executed) |
| `pdf` | `markdown` | `application/pdf` | `pdf` |
| `docx` | `markdown` | Word Open XML MIME | `markdown` (saved Markdown source) |
| `xlsx` | `sheets_json` | Excel Open XML MIME | `table` |
| `pptx` | `slides_json` | PowerPoint Open XML MIME | Phase 2b; converter not enabled yet |

For `sheets_json`, `content` is JSON with a `sheets` array. Each sheet has `name`, `headers`, and `rows`. Cells may be text, finite numbers or empty/null. A text value beginning with `=` is written as a formula after formula-safety validation. Macros and external workbook links are not supported.

The server validates the format/sourceFormat pairing. Invalid JSON, invalid sheet structures, invalid formulas, oversized sources or unsupported output formats become an `error_card`; no broken download artifact is stored. The canonical `mime` is not trusted to select the output format: the backend assigns the final MIME from `format`.

Successful artifacts create one `agent_artifacts` record with `message_id`, `format`, `source_format`, `source_content`, `preview_kind`, `version`, private storage path, file name, MIME type and byte size. `source_content` is the original UTF-8 input and is kept for typed preview and later editing. The binary file remains in the private artifact storage bucket.

### Typed preview endpoint

`POST /api/v1/agent/artifacts/typed-preview`

Request:

```json
{ "artifactId": "uuid" }
```

The endpoint requires the user's Supabase bearer token and verifies that the artifact belongs to that user. It returns `{ "ok": true, "preview": { ... } }`. Common preview fields are `artifactId`, `kind`, `format`, `sourceFormat`, `title`, `fileName`, `mimeType`, `byteSize`, `version`, `createdAt` and a time-limited `downloadUrl`.

- `pdf`: `kind: "pdf"` and `url` (the signed PDF URL).
- `md` and `docx`: `kind: "markdown"` and `content` (saved Markdown source).
- `txt`: `kind: "text"` and `content`.
- `json` and `html`: `kind: "code"` and `content`. HTML is never rendered/executed by the app preview.
- `csv` and `xlsx`: `kind: "table"` and `sheets`, with sheet `name`, `headers`, `rowCount` and first 50 `rows` per sheet.
- Existing websites: `kind: "website"`, `previewUrl` and `downloadUrl`; keep using the existing isolated website preview.

This action is implemented in the existing `api/v1/agent/artifacts/[action].ts` Vercel function. It does not add another serverless function. The existing `POST /api/v1/agent/artifacts/resolve` endpoint remains available to refresh a download URL; website bundle per-file links continue through `resolve-file`.
