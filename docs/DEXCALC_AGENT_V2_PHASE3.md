# DexCalc Agent V2 — Phase 3: Attachments

## Scope delivered

- Reuses the existing private `agent-attachments` Storage bucket and upload-url / complete / resolve endpoints.
- Adds a persisted per-attachment extraction job and private extracted-chunk table.
- Existing `agent_attachments.status` remains the upload lifecycle state, so the Android upload contract does not change. A separate `extraction_status` reports pending, queued, processing, ready, skipped or failed.
- The existing upload-complete route queues extraction and uses Vercel `waitUntil` to continue after the response. Older ready uploads with a pending extraction state are backfilled the first time the thread is used in V2. Jobs are persisted and can be re-queued by repeating the idempotent completion call after a failed run.
- Text, Markdown and CSV use direct extraction. PDF, DOCX, PPTX, XLSX and RTF use OfficeParser. PDFs are text-parsed first; OCR is retried only when embedded text is effectively absent.
- Images get one caption plus visible-text transcription call when the extraction flag is enabled.
- Text is split into approximately 700-token chunks with overlap. PDF page, presentation slide, spreadsheet sheet and section metadata are retained when supplied by the parser.
- CSV stores its headers, data-row count and up to 20 sample rows. XLSX sheet profiles are generated from parser chunks; row counts are marked as estimates.
- An extractive summary and compact per-file manifest are stored. Each manifest summary is capped at 180 characters; table profile details are injected only when the user asks about sheets, columns or rows. Subsequent V2 turns get the manifest and up to four matching chunks via PostgreSQL full-text search; explicit page-range requests use a bounded page read when the file can be identified.
- Prompt-injection patterns are flagged and recorded. Retrieved text is sent as untrusted source material, not instructions.
- Deleting an attachment cascades to its job and chunks.

## Safeguards and fallback

- The feature is gated by `AGENT_V2`; production remains disabled by default.
- Private Storage URLs remain short-lived. The backend downloads files with its server-only Supabase client.
- The original file is retained; extracted text is an additional index, not a replacement.
- Native file input remains the fallback while extraction is pending, skipped or failed. Once extraction is ready, V2 sends the manifest and relevant chunks rather than the entire original file.
- Extraction is currently limited to 20 MiB per file to stay within the existing Vercel Hobby function lifecycle and memory envelope; larger files remain available through the existing native-file path.
- The OCR pass relies on OfficeParser's OCR assets and may fail or time out; that is recorded as a failed extraction and native input remains available.
- Image caption/OCR calls use the configured fast model once per uploaded image; usage totals are retained on the extraction job.
- No embeddings, paid queue service or new serverless API function files are introduced.

## Tests and acceptance status

- Phase 3 unit tests cover the 760-token chunk ceiling/overlap, CSV quoted fields and sampling, prompt-injection detection, strict file tool schemas and server tool call parsing.
- Phase 3 evals cover PDF, Office, spreadsheet, image and prompt-injection document requests.
- The blueprint's `under 20% of the first-turn cost` acceptance requires a controlled Preview comparison using a real 40-page PDF and provider usage records. It is not claimed from unit tests or token estimates alone.
- The document route now declares two strict server-only function tools, `agent_file_search(file_id, query)` and `agent_file_read(file_id, page_range)`. They are exposed only when the thread has at least one extracted-ready file. Every call verifies attachment ownership and thread membership, limits search to four chunks, limits page reads to eight pages/twelve chunks, stores the tool result and emits observable run events.
- File tools execute only on the backend. They never enter the Android tool allowlist and never bypass device approvals. If extraction is still pending/skipped/failed, the existing native attachment input remains the fallback.
- Model tool calls are handled with the same Responses API continuation loop and a four-round cap; raw SSE is not required and Android continues polling the persisted status/events.
- Long OCR/extraction jobs are best-effort in the existing Vercel function lifecycle. The database job state is durable, but a separate scheduled worker/queue is not deployed; retry is triggered by repeating completion for the same attachment.

## Runtime compatibility

- Vercel's primary project is configured for Node 26.x. The branch package engine is set to Node 26.12.1 or later in the 26 line, matching the Vercel project and the OfficeParser 8.9.0 runtime floor.
