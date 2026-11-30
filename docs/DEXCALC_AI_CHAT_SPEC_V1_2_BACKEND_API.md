# DexCalc AI Chat Spec v1.2 — Backend API handoff

This document supplements the original v1.2 specification with the concrete routes and payloads implemented by the backend. All routes require the same authenticated DexCalc session used by the existing Agent endpoints. Responses are private and non-cacheable.

## 1. Message send and reconciliation

**POST** `/api/v1/agent/start`

Send a new user message with `threadId` (or `conversationId`), `message`, optional `attachments`, and a client-generated UUID `clientMessageId`.

The successful response includes:

- `threadId`, `runId`
- `userMessageId`, `userSeq`, `clientMessageId`
- `assistantMessageId`, `assistantSeq`, `assistantMessageStatus`
- `structuredResponse` when the reply is already complete
- `status`, `events`, `pendingToolRequests`, `pendingApprovals`

Use `assistantMessageId` and `runId` to reconcile the assistant placeholder. Never append a second assistant message when the response already matches the local placeholder.

HTTP 409 `RUN_IN_PROGRESS` means the thread already has an active run. HTTP 409 `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST` means the same clientMessageId was reused with different content; generate a new UUID for a new message.

## 2. History and thread lifecycle

These operations are multiplexed through the existing status function to stay within the Vercel Hobby function limit.

**GET** `/api/v1/agent/status?mode=threads&limit=30`

Returns `threads`, `hasMore`, and `nextCursor`. Each thread includes `id`, `title`, `createdAt`, `updatedAt`, and `lastMessageAt`. Pass the cursor fields back as `beforeUpdatedAt` and `beforeId` to load the next page.

**GET** `/api/v1/agent/status?mode=messages&threadId=<uuid>&afterSeq=0&limit=100`

Returns messages ordered by server-assigned `seq`, plus `hasMore` and `nextAfterSeq`. Omit `afterSeq` or pass zero for the initial page. For incremental sync, pass the largest confirmed local sequence.

Each message includes `messageId`, `seq`, `role`, `clientMessageId`, `runId`, `status`, `content`, `attachments`, `createdAt`, and `structuredResponse` where applicable.

**GET** `/api/v1/agent/status?mode=search&q=<text>`

Searches the current user's non-incognito, non-deleted thread titles and message text. Search text must contain at least two characters.

**POST** `/api/v1/agent/status` with body:

```json
{ "action": "rename_thread", "threadId": "<uuid>", "title": "New title" }
```

**POST** `/api/v1/agent/status` with body:

```json
{ "action": "delete_thread", "threadId": "<uuid>", "confirm": true }
```

Delete is a soft delete. Android must obtain user confirmation before sending the request. The existing HTTP DELETE form is also supported: `DELETE /api/v1/agent/status?threadId=<uuid>`.

A history-row tap is navigation only: pass the `threadId` into the chat screen and call the messages endpoint. Do not call the run endpoint.

## 3. Generated artifact library and typed preview

These routes share the existing `/api/v1/agent/artifacts/[action]` function.

**GET** `/api/v1/agent/artifacts/list?limit=30`

Returns generated artifacts for the signed-in user, newest first, with a `nextCursor` containing `createdAt` and `id`. For the next page pass `beforeCreatedAt` and `beforeId`. Each result includes `artifactId`, `threadId`, `messageId`, `artifactType`, `title`, `fileName`, `mimeType`, `format`, `sourceFormat`, `previewKind`, `byteSize`, `version`, and `createdAt`.

**POST** `/api/v1/agent/artifacts/typed-preview`

Request:

```json
{ "artifactId": "<uuid>" }
```

Response: `{ "ok": true, "preview": { "artifactId": "...", "kind": "...", "format": "...", "fileName": "...", "mimeType": "...", "byteSize": 0, "version": 1, "...": "type-specific preview fields" } }`

Use `preview.kind` to select the viewer: `pdf`, `markdown`, `text`, `code`, `table`, or `website`. Markdown and DOCX previews use retained source text; CSV and XLSX previews return typed sheet data. HTML is source/code and is never executed by this endpoint. Website preview is separately sandboxed.

**POST** `/api/v1/agent/artifacts/rename`

```json
{ "artifactId": "<uuid>", "title": "Updated title" }
```

**POST** `/api/v1/agent/artifacts/delete`

```json
{ "artifactId": "<uuid>", "confirm": true }
```

Delete removes the item from the user's library by marking its status deleted; it does not expose storage paths.

**POST** `/api/v1/agent/artifacts/resolve`

```json
{ "artifactId": "<uuid>" }
```

Returns a fresh signed download URL. Do not store signed URLs permanently; request a new one when expired.

**POST** `/api/v1/agent/artifacts/resolve-file`

```json
{ "artifactId": "<uuid>", "path": "relative/source/path" }
```

Resolves one source file inside a website or bundle artifact.

**GET** `/api/v1/agent/artifacts/preview?artifactId=<uuid>&token=<signed-token>`

Serves the backend-sandboxed website preview. Do not load generated HTML into the Android app's own WebView without the provided sandbox/CSP policy.

## 4. Download and source formats

The canonical `download` block accepts these output `format` values: `pdf`, `md`, `txt`, `csv`, `json`, `html`, `docx`, `xlsx`, and reserved `pptx`.

The `sourceFormat` values are `markdown`, `plain`, `csv`, `json`, `html`, `sheets_json`, `slides_json`, and `files`.

Implemented conversions for this phase: Markdown to PDF/DOCX, plain text, Markdown, CSV, JSON, HTML, and sheets_json to XLSX. PPTX/slides_json remains Phase 2b and must not be presented as available.

After materialization, the renderer adapter supplies Android's final `fileName`, `mimeType`, `format`, `byteSize`, `artifactId`, and `downloadUrl`. Android should request typed preview using `artifactId`, not parse office binary formats itself.

## 5. Knowledge skills

The server-side tools `agent_skill_search` and `agent_skill_load` are not Android endpoints; the model invokes them inside an agent run.

- Capability skills remain code-reviewed packages in `skills/`; they may grant only their reviewed tools and renderer blocks after the server intersects them with device capability and original user intent.
- Knowledge skills live in `public.agent_knowledge_skills`. Add or edit them in Supabase. The table only permits `kind='knowledge'`; the backend always returns empty `allowedTools` and `allowedBlocks` for these rows.
- Each run may load at most three skills total and at most one additional capability skill. Knowledge instructions are length/token-budget capped and persisted in run state so follow-up calls retain them.

Example administrator insert:

```sql
insert into public.agent_knowledge_skills
  (id, name, description, triggers, instructions, enabled, version, kind, token_budget)
values
  ('pdf-design', 'PDF Design', 'Guidance for readable PDF guides and reports',
   array['pdf', 'guide', 'report', 'ebook'],
   'Use a clear heading hierarchy, concise sections, practical examples and readable tables.',
   true, '0.1.0', 'knowledge', 500);
```

Do not place capability tools or renderer grants in the knowledge table.

## 6. Database deployment requirement

The v1.2 migrations must be applied to the DexCalc Supabase project before deploying the v1.2 backend code. They add the message sequence/status columns and one-assistant/one-active-run safeguards, image dimensions and thread soft deletion, artifact source/preview metadata, and the knowledge-only skills table. The migrations are additive, but Phase 1 also backfills message sequence numbers and hides superseded duplicate assistant rows, so review the migration results after application.
