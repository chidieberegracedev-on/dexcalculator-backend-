# DexCalc Agent V2 — Phase 6: Resumable Builds and Streaming

## Scope

Phase 6 adds a resumable build path for websites, project bundles and single downloadable text files. It reuses the existing agent run state, processing lease, run-event timeline, private artifact bucket and Android start/status endpoints.

## Build pipeline

1. `POST /api/v1/agent/start` classifies the request. When `AGENT_V2=true` and the route is `build`, it starts the two-step build path instead of the ordinary chat response.
2. The planner uses the configured fast model and returns a strict JSON file plan. The backend validates output type, 1–12 files, unique relative paths, supported MIME types, a declared HTML entry page for websites/bundles, and exactly one file for a single download.
3. The run's `agent_run_state.provider_state.buildJob` stores the validated plan, original request, next file index and completed file paths. The run remains `running`.
4. Each authenticated `GET /api/v1/agent/status?runId=...` call advances at most one planned file using the existing 45-second processing lease. The build model streams that file through OpenAI's Responses API with `stream: true`.
5. The parser accepts only a completed provider response, exact first-line marker `===FILE path===`, matching planned path and non-empty content. It rejects additional markers, traversal/hidden paths and files beyond existing artifact size limits.
6. Each file is staged in the existing private `agent-artifacts` bucket beneath the authenticated user's thread/run path. The run state advances only after the upload succeeds. The backend emits `build_file_started`, `build_file_completed` and a `block.completed` progress event.
7. When all files exist, the backend reads them in plan order and passes a canonical website, bundle or download response through the existing structured-response validator and artifact materializer. The final assistant response and private preview/download metadata use the existing Android response contract. Temporary staged files are then removed.

The backend owns the OpenAI SSE connection. Android receives progress through the existing status-polling response and persisted events; this phase does not change the Android transport to SSE.

## Guardrails and limits

- Maximum 12 files in one plan.
- Website and single download use the existing 2 MiB single/total artifact limit.
- Bundle files use the existing 5 MiB per-file and 10 MiB total limits.
- Safe relative paths only; dot-prefixed/hidden path segments, absolute paths, drive-qualified paths, empty segments, `.` and `..` are rejected.
- Generated paths and MIME types must match the validated plan exactly; missing/duplicate/extra files are rejected.
- No raw generated file is published. Staging is private; final artifacts are materialized through the existing private artifact code and CSP-protected preview route.
- The configured provider request timeout remains 25 seconds. The planner is one request; each individual file is a separate status-triggered request. This avoids relying on a single long-running function for a 12-file build.
- No external queue, new database table, new API function entrypoint, paid plan, or new storage bucket is introduced.

## Events and Android integration boundary

The status response already returns the run's persisted event timeline. Phase 6 adds:
- `build_plan_started` and `build_plan_completed`
- `build_file_started` and `build_file_completed`
- `block.completed` events carrying per-file progress and a final completion label

The existing status envelope returns the final assistant payload in `assistant` / `structuredResponse`. The Android client source is not in this backend repository, so actual client polling cadence and rendering of the progress block events remain to be confirmed in an Android integration test. The backend does not claim that native UI is already wired to show the new progress events.

## Verification

- Phase 6 unit tests cover a 12-file plan, more than 12 files, unsafe paths, hidden path rejection, duplicate/missing files, invalid entry file, one-file downloads, marker parsing, marker mismatch/extra marker, empty files, exact generated file set, per-file and total byte limits, and canonical response schema validation for website/bundle/download outputs.
- Phase 6 evals cover build route selection for websites, multi-page sites, bundles, downloads and non-build prompts.
- The latest head commit has not received a Vercel build. Both linked Vercel Preview projects currently return a `build-rate-limit` failure context, so the full latest-head typecheck, unit tests and evals have not run.
- A Preview build of an earlier intermediate commit did compile far enough to expose one TypeScript closure-narrowing error in the stream reader. That error was fixed by keeping streamed response state in a mutable object, but the corrected head has not yet been rebuilt by Vercel.
- The 12-file acceptance is currently a deterministic plan/parser/schema fixture; no live 12-file OpenAI generation benchmark has yet been run. Per-run provider usage is recorded separately as `build_plan` and `build_file`; no token/cost or duration savings claim is made without an end-to-end measurement.

## Rollout and rollback

`AGENT_V2` remains `false` by default. Keep it off until Preview checks, Android event/poll integration and a live end-to-end build are accepted. Rollback is to leave or restore `AGENT_V2=false`; the Phase 6 code path is not entered when the flag is off. No Production environment variable or deployment is changed by this PR.
