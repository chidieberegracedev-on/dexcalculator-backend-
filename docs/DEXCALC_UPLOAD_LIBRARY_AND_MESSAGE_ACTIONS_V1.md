# DexCalc Upload Library and Message Actions API v1

This contract extends the existing Agent API. It does not replace the current chat, structured response blocks, calculator renderer, or typing panel.

Base URL: https://dexcalculator-backend.vercel.app/api/v1

The Vercel Hobby plan has a hard limit of twelve Serverless Functions per deployment. To preserve the existing plan and the existing route count, the new library operations are multiplexed through the existing /agent/status function using the resource query parameter. Feedback and regeneration are multiplexed through the existing /agent/start function using the action field. Android must use the exact paths and request bodies in this contract; do not call standalone /uploads or /messages paths.

All routes require the authenticated Supabase access token in the Authorization: Bearer header. Never send a Supabase secret key, OpenAI key, storage path, signed URL, or raw file bytes in a chat request.

## 1. Upload flow

The handoff suggests multipart upload through the backend. The implementation deliberately uses a signed direct-to-Supabase upload: Vercel Functions have a 4.5 MiB request-body limit by default, while the private storage bucket accepts files up to 50 MiB. Android sends metadata to Vercel and the file bytes directly to the returned signed URL.

### 1.1 Reserve an upload

POST /agent/status?resource=uploads

Request JSON (POST /agent/status?resource=uploads):
    {
      "name": "monthly-budget.pdf",
      "mime": "application/pdf",
      "sizeBytes": 384000,
      "sha256": "64-character-lowercase-sha256-hex"
    }

sha256 is optional. It is a preflight dedupe hint; the server calculates and verifies the actual digest after upload.

New upload response (201):
    {
      "ok": true,
      "deduplicated": false,
      "uploadId": "3f8a1b7a-1e19-4c5d-8a25-2f6e9c74e520",
      "kind": "file",
      "name": "monthly-budget.pdf",
      "mime": "application/pdf",
      "sizeBytes": 384000,
      "uploadUrl": "https://<private-signed-upload-url>",
      "method": "PUT",
      "headers": { "Content-Type": "application/pdf" },
      "thumbnailUploadUrl": "https://<private-signed-thumbnail-upload-url>",
      "thumbnailMethod": "PUT",
      "thumbnailHeaders": { "Content-Type": "image/jpeg" },
      "expiresInSeconds": 7200,
      "thumbnailMaxBytes": 524288
    }

For a verified duplicate, response is 200 and contains deduplicated=true plus an upload object with uploadId, kind, name, mime, sizeBytes, sha256, createdAt, status and thumbUrl. The app should skip the byte upload in this case.

For a new upload, PUT bytes directly to uploadUrl using the exact method and headers returned. Do not send file bytes to Vercel. When thumbnailUploadUrl is present, create a JPEG thumbnail and PUT it with the returned headers; maximum 512 KiB. For photos, Android can resize/crop the selected image. For PDF files, Android should render page one with PdfRenderer and upload that page as JPEG. Other document types use a compact file-card fallback. The signed upload reservation expires after two hours.

### 1.2 Verify and finalize

POST /agent/status?resource=upload-complete

Request (POST /agent/status?resource=upload-complete):
    { "uploadId": "3f8a1b7a-1e19-4c5d-8a25-2f6e9c74e520", "sha256": "optional-64-char-hex" }

Response:
    {
      "ok": true,
      "deduplicated": false,
      "upload": {
        "uploadId": "3f8a1b7a-1e19-4c5d-8a25-2f6e9c74e520",
        "kind": "file",
        "name": "monthly-budget.pdf",
        "mime": "application/pdf",
        "sizeBytes": 384000,
        "sha256": "server-verified-digest",
        "createdAt": "2026-11-26T20:00:00.000Z",
        "status": "ready",
        "thumbUrl": "https://<short-lived-private-preview-url>"
      }
    }

The backend reads the stored object, checks size and MIME metadata, calculates SHA-256 itself, and deduplicates within the signed-in account.

## 2. Library

GET /agent/status?resource=uploads&kind=all&q=budget&cursor=<opaque-cursor>&limit=50

- kind: all, photo or file (default all).
- q: optional filename search.
- cursor: omit on first page; then pass nextCursor.
- limit: 1–100 (default 50).

Response:
    {
      "ok": true,
      "uploads": [{
        "uploadId": "3f8a1b7a-1e19-4c5d-8a25-2f6e9c74e520",
        "kind": "photo",
        "name": "receipt.jpg",
        "mime": "image/jpeg",
        "sizeBytes": 245760,
        "sha256": "…",
        "createdAt": "2026-11-26T20:00:00.000Z",
        "status": "ready",
        "thumbUrl": "https://<short-lived-private-thumbnail-url>"
      }],
      "hasMore": false,
      "nextCursor": null
    }

Newest items are first. Preview and thumbnail URLs last 15 minutes. thumbUrl can be null; show a file tile or resolve the item again instead of a broken image.

GET /agent/status?resource=upload&uploadId={uploadId}

Returns {ok:true, upload:{uploadId,kind,name,mime,sizeBytes,sha256,createdAt,status,url,thumbUrl,urlExpiresInSeconds:900}}. Call GET /agent/status?resource=upload&uploadId={uploadId}. The url is short-lived and must not be stored in chat history.

DELETE /agent/status?resource=upload&uploadId={uploadId}

Returns {ok:true,uploadId,deleted:true}. Call DELETE /agent/status?resource=upload&uploadId={uploadId}. This soft-deletes the library entry; it does not remove copies already attached to existing conversations.

## 3. Send attachments

POST /agent/start

Request:
    {
      "message": "Please summarize these receipts.",
      "conversationId": "0e1d0e1b-5a55-4b37-a82d-e4c8c9c47c20",
      "clientMessageId": "19a1e2a7-5bcd-4b1b-b620-a8f0a9e4f777",
      "attachments": [
        { "uploadId": "3f8a1b7a-1e19-4c5d-8a25-2f6e9c74e520" }
      ]
    }

Maximum eight attachments per message. New library selections should use attachments: [{uploadId}]. For compatibility, the backend also detects account-owned ready Library upload IDs that older Android builds may have placed in attachmentIds, converts them into conversation-scoped attachment records, and reuses the stored object. Existing conversation attachment IDs remain supported. The backend checks account ownership and conversation ownership before linking, then reuses the current extraction pipeline without uploading file bytes again.

Successful start responses and every completed status-poll response include the structuredResponse plus a stable top-level messageId when the assistant message has been persisted. Android must upsert/update a message by messageId (and associate in-flight placeholders with runId); it must never append the same completed assistant payload again on each poll. Do not insert the same reply separately from both start response and status response. History messages include id, messageId, attachments, and for each attachment uploadId, attachmentId, name, mime, sizeBytes, kind, thumbUrl and previewUrl. Signed preview URLs are regenerated from IDs; do not persist the URLs.

## 4. Feedback and regenerate

POST /agent/start

Use POST /agent/start with action=feedback in the JSON body:
    { "action": "feedback", "messageId": "<assistant-message-uuid>", "rating": "up" }
    { "action": "feedback", "messageId": "<assistant-message-uuid>", "rating": "down", "reason": "It missed an important detail." }
    { "action": "feedback", "messageId": "<assistant-message-uuid>", "rating": null }

Response: { "ok": true, "messageId": "<assistant-message-uuid>", "rating": "up" }

One row is stored per user/message. Up replaces down, down replaces up, and null clears. The history DTO returns feedback as up, down or null and feedbackReason if present.

POST /agent/start

Request body: { "action": "regenerate", "messageId": "<assistant-message-uuid>" }

This uses the existing run envelope and returns runId/status/structuredResponse and the replacement messageId when ready. For background work, wait for the completed event, which carries messageId. The server recovers the original user prompt and attachment references, creates a hidden internal regeneration request, links the replacement to the old message, and hides the old visible version only after the new answer is saved. The previous version is retained.

## 5. Limits and errors

- Original file: maximum 50 MiB.
- Active library: maximum 500 items per user, including pending upload reservations.
- Attachments per chat message: maximum 8.
- Image/PDF thumbnail: maximum 512 KiB, JPEG.
- Signed upload URL: two hours; signed preview/file URL: 15 minutes.
- Library paging: 1–100 items.
- Feedback reason: maximum 500 characters.
- Allowed MIME types: JPEG, PNG, WebP, PDF, plain text, Markdown, CSV, RTF, DOC/DOCX, XLS/XLSX, PPT/PPTX.

Important error codes:
- 400 UPLOAD_METADATA_INVALID: missing or malformed metadata.
- 400 UPLOAD_TYPE_NOT_ALLOWED: unsupported MIME type.
- 400 UPLOAD_SIZE_INVALID: file is empty or larger than 50 MiB.
- 400 UPLOAD_CURSOR_INVALID / UPLOAD_KIND_INVALID: malformed filter or cursor.
- 404 UPLOAD_NOT_FOUND: missing, deleted or not owned by the account.
- 409 UPLOAD_NOT_PENDING: reservation cannot be finalized.
- 409 UPLOAD_OBJECT_MISSING: signed upload did not create the object.
- 409 UPLOAD_NOT_FOUND_OR_NOT_OWNED: selected upload IDs are not available to this account.
- 410 UPLOAD_EXPIRED: reservation expired; request a new one.
- 429 UPLOAD_QUOTA_EXCEEDED: active library reached 500 items.
- 400 TOO_MANY_ATTACHMENTS: more than eight attachments.
- 404 MESSAGE_NOT_FOUND: assistant message is missing for this user.
- 400 FEEDBACK_RATING_INVALID: rating is not up, down or null.
- 409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST: clientMessageId was reused for a different submission.
- 502 UPLOAD_COMPLETE_SAVE_FAILED: verified upload could not be finalized.

The new library actions are query-multiplexed under GET/POST/DELETE /agent/status; feedback uses POST /agent/start with action=feedback; regeneration uses POST /agent/start with action=regenerate. The API deliberately does not expose additional serverless route files on this Vercel Hobby deployment.

All errors use the existing envelope: {ok:false,error:{code,message}}. Show the plain-language message and offer Retry where appropriate. Never show storage paths, signed tokens or raw Supabase errors.

## 6. Text rendering and streaming

The current backend returns a validated structured JSON response after generation; it does not yet provide a live token stream of schema-constrained text blocks. Do not invent text_delta events or label post-response chunks as model streaming.

For this Android update, animate complete text blocks using the handoff rule: reveal about three characters every 10 ms, then settle on the full text. Auto-scroll only while the user is at the bottom. Show instantly when Android's remove-animations preference is enabled. Real token streaming requires a separate Responses API stream parser that safely reassembles and validates the structured JSON.

## 7. Android UI requirements

- Preserve the current chat screen, response block renderers and typing panel. Only add the requested + sheet/library, attachment previews, text presentation and completed-reply actions.
- Composer: small rounded image thumbnails and compact document cards, each removable with X. Display upload progress over the item, using DexCalc green rather than introducing a new orange theme colour.
- Thread: a single image is right aligned, rounded, cropped and about half the available chat width. Multiple images use separate thumbnails in a two-column grid for two to four items and a three-column grid for five to eight. Never flatten them into a single collage bitmap.
- Documents appear as compact file cards with icon, filename, type/extension and size. Tapping opens the authenticated preview from a freshly resolved signed URL.
- Single image opens a full-screen zoomable viewer. Documents download to a safe cache file and open via Android system viewer/Content URI using FileProvider or an appropriate Android document-viewer flow. Clean up temporary files.
- After each completed assistant reply, show six muted 40dp icons in order: Copy, Share, Read aloud, Good response, Bad response, Retry. Hide while the response is running.
- Copy reply text only, not block labels; Share uses Android share sheet; TTS tap toggles start/stop and uses green speaking state; Good/Bad persist feedback; Retry invokes regenerate and replaces the visible answer when ready.
- Do not restyle or move the typing panel. The + button only changes what it opens.
