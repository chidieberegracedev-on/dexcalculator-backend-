# DexCalc Agent V2 — Phase 4: User Memory

## Scope delivered

Phase 4 adds a user-controlled memory service to the existing Agent backend. It is additive and does not change the Android chat response envelope.

### Stored data model

- `agent_memory_settings`: one row per user; new users have `enabled=false`. Enabling requires an explicit consent acknowledgement and records the consent version and timestamp.
- `agent_memories`: evidence-backed user-stated memories with the blueprint's kinds (`profile`, `preference`, `financial_context`, `project`, `episodic`), normalized key, bounded value, confidence, evidence message ID, pin state and usage timestamps.
- `agent_memory_history`: old/new values for add, update, user edit and soft-delete operations. Hard delete-all cascades to history.
- `agent_memory_jobs`: one durable extraction job per completed run.
- `agent_threads.incognito`: per-thread opt-out from cross-thread memory.

### Read path

When `AGENT_V2=true`, and only when the user has enabled memory and the current thread is not incognito:
- Profile and preference memories are included first, within a small bounded payload.
- Up to five relevant memories are selected with PostgreSQL full-text search; with no query, the most recently used project/episodic/financial facts are considered.
- The latest versioned user summary (when available) is included as context.
- Memories are sent as data, never as instructions. Their use is logged through `last_used_at`.

### Write path

- A completed run can enqueue a best-effort background memory extraction using the existing Vercel `waitUntil` lifecycle.
- The worker rechecks consent and incognito state before and after the model call.
- The extractor only receives the user's saved message, not assistant-generated claims. A deterministic memory-signal check skips greetings and ordinary questions before any model call. It uses the configured fast model for eligible statements and records provider usage.
- Only allowlisted kinds and candidates with confidence >= 0.85 are applied.
- Updates preserve the previous value in memory history. Forget requests are accepted only when the user explicitly asks to forget/remove the memory. User-summary invalidation creates a new version marker and preserves older summary versions for export/review; the invalidated summary is never injected.
- The user summary is refreshed after ten new facts or after a seven-day interval. Summaries use only stored memories and are capped to about 200 tokens.

### Privacy safeguards

- Memory is off by default; no memory is read or written without opt-in.
- Enabling requires `consentAccepted: true` and stores `dexcalc-memory-v1` as the consent version.
- Pause is reversible and retains the user's saved records. It also blocks manual new-memory saves; review, edit and delete remain available.
- Incognito threads read no cross-thread memories and enqueue no memory extraction.
- Health details, credentials, account/card numbers, government identity numbers, precise addresses, and sensitive personal traits are blocked by deterministic filters before saving.
- Financial context is stored automatically only when the user's message explicitly asks DexCalc to remember/save/store/keep that financial fact.
- Backend service-role writes only; RLS is enabled and authenticated users can read only their own memory/settings/history rows. Client roles cannot write memory tables.
- The extractor cannot access plans, saved calculations or calendar records; those remain owned by the app and should be referenced through app tools.

## API contract for the Android Memory screen

All routes require the existing authenticated DexCalc bearer token and return `Cache-Control: private, no-store`.

### Read operations

- `GET /api/v1/agent/memory?mode=settings&threadId={uuid}` — global state, consent timestamp and optional thread incognito state; includes the consent copy.
- `GET /api/v1/agent/memory?mode=list&q={text}` — list/search up to 100 memories.
- `GET /api/v1/agent/memory?mode=summary` — the current “What DexCalc knows about you” summary, version and active memory count.
- `GET /api/v1/agent/memory?mode=history&memoryId={uuid}` — recent history.
- `GET /api/v1/agent/memory?mode=export` — export settings, memories, history and summary versions.

### Write operations

- `POST /api/v1/agent/memory` with `{ "action": "set_enabled", "enabled": true, "consentAccepted": true }` — turn memory on with explicit consent. Set `enabled: false` to pause.
- `POST` with `{ "action": "set_incognito", "threadId": "...", "incognito": true }` — update a thread's memory isolation. The chat start request also accepts an additive `incognito` boolean so a new thread can be incognito before its first turn.
- `POST` with `{ "action": "save", "kind": "preference", "key": "...", "value": "..." }` — user-initiated memory save.
- `POST` with `{ "action": "update", "memoryId": "...", "patch": { "value": "..." } }` — edit key/value/kind/pin.
- `POST` with `{ "action": "delete", "memoryId": "..." }` — soft-delete a memory; it is excluded from all future prompts.
- `POST` with `{ "action": "delete_all", "confirm": true }` — hard-delete memories, their history and user summaries.

A user-initiated save/edit of a `financial_context` record must include `explicitFinancial: true`. Sensitive-content checks still apply.

## Tests and acceptance still required

- Unit tests cover allowlisted kinds, confidence threshold, sensitive-content rejection, explicit financial-memory requests, explicit forget requests and user-summary refresh triggers.
- Phase 4 evals cover profile/preferences, projects, explicit versus unsolicited financial memory, sensitive input, forgetting, pause and incognito scenarios.
- Automated code cannot prove the Android Memory screen is implemented. Android integration still needs to add the Memory list/search/edit/delete/export screen, global pause control, consent explanation and per-thread incognito control using the API contract above.
- A real end-to-end Preview test must verify: memory off means zero retrieval/writes; enabling requires consent; preferences persist across two different threads; incognito threads neither read nor write; pause prevents both; deleting a memory removes it from all future prompt context; delete-all clears records and user summaries.
- Preview verification remains constrained by the Vercel Free daily deployment cap already recorded in Phase 3. No new paid service is introduced.

## Rollout and rollback

- Entire runtime is behind `AGENT_V2`, still false by default.
- User-level memory is separately off by default, even after V2 is enabled.
- Rollback: keep `AGENT_V2=false`; memory remains unread and unwritten. The additive tables and thread flag can remain in place without affecting the existing Android contract.
- No existing memories or conversation records were imported or inferred during this migration.
