# DexCalc Backend

Server-side API for DexCalc. This repository is designed for deployment as **Vercel Node.js Functions** and uses a dedicated Supabase project for Auth, PostgreSQL, and agent-run persistence.

## Architecture

```text
DexCalc Android
  ├─ Room database (local source of truth for existing financial data)
  ├─ Supabase Auth session (user access token)
  └─ HTTPS requests
       ↓
Vercel Node.js Functions (Dublin: dub1)
  ├─ Verify Supabase user access token
  ├─ Enforce request limits and user ownership
  ├─ Orchestrate OpenAI Responses API
  ├─ Persist threads, runs, messages and events
  └─ Return typed responses / local-tool requests
       ↓
Supabase (Ireland: eu-west-1)
  ├─ Auth
  ├─ PostgreSQL + RLS
  └─ Realtime run events (enable when the mobile event stream is ready)

OpenAI API (server-side key only)
```

Vercel is the API host. Supabase is the identity and data layer. The backend does not replace Room or copy the user's whole financial database to the cloud. Android-local actions such as reading or changing Plans, Calendar items, reminders, calculations, alarms and widgets remain on-device and are exposed through an allowlisted tool protocol.

## Runtime and region

- Node.js 22+
- TypeScript
- Vercel Functions
- Function region: `dub1` (Dublin), intended to sit close to the Supabase Ireland project (`eu-west-1`)
- API prefix: `/api/v1`

## Current status

The repository is initialized with strict TypeScript settings, Vercel region configuration, a server-only environment configuration module, and `GET /api/health`.

The dedicated DexCalc Supabase project is provisioned and healthy in Ireland (eu-west-1): `acazxzptrsqavutyhwlc`. The initial agent schema has been applied and verified. Studio Ai is paused; do not connect this backend to Studio Ai or Up Skills.

## Environment variables

Configure these in **Vercel → Project → Settings → Environment Variables**:

| Name | Purpose |
|---|---|
| `SUPABASE_URL` | `https://acazxzptrsqavutyhwlc.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_sYRQDs8tkpo9OhQ7jy2Icw_i0pG8dDa` (safe public key; does not authenticate a user) |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key for backend writes; never expose to Android |
| `OPENAI_API_KEY` | Secret OpenAI API key from the OpenAI API dashboard; server-side only |
| `OPENAI_MODEL_ID` | Optional override; defaults to `gpt-6-luna` (cost-efficient GPT-6 model with Responses function calling and Structured Outputs) |
| `DEXCALC_APP_ENV` | Optional environment label |

Never commit real environment values. Never put the OpenAI API key, Supabase secret key, or service-role key in the Android app, GitHub, or a `NEXT_PUBLIC_*` variable. The client must send a real Supabase user access token in the Authorization header; a publishable key alone does not authenticate a user.

## Deploy on Vercel

1. In Vercel, choose **Add New → Project** and import this private GitHub repository: `chidieberegracedev-on/dexcalculator-backend-`.
2. Use the Other framework preset (Vercel detects the `api/` functions).
3. Keep the repository root as the Root Directory.
4. Add the environment variables above after the dedicated DexCalc Supabase project is ready.
5. Deploy. Vercel will create preview deployments for branches and production deployments from the configured production branch.
6. Test `GET /api/health`; it returns HTTP 503 until all required environment variables are configured, and HTTP 200 after configuration is present.

## Planned API surface

- `GET /api/health` — deployment and environment readiness
- `POST /api/v1/agent/start` — authenticate, create a run, begin an OpenAI response
- `POST /api/v1/agent/continue` — submit Android-local tool results and continue the interaction
- `POST /api/v1/agent/approve` — accept or reject a consequential operation
- `POST /api/v1/agent/cancel` — cancel a run
- `GET /api/v1/agent/status` — read run state and events
- `GET /api/v1/agent/skills` — list app-owned skill metadata

Agent endpoints will be added with the matching database schema and RLS policies, rather than shipping routes that cannot persist or authorize correctly.

## Development

```bash
npm install
npm run typecheck
``

Local Vercel development:

```bash
npx vercel dev
``

Do not use production credentials in local development.


## Agent reliability and response-contract work

The integration contract is versioned and documented in:
- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md` — native Android render block types and exact JSON examples
- `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json` — strict machine-readable schema used by OpenAI Structured Outputs
- `docs/DEXCALC_ANDROID_BACKEND_CONTRACT_V1.md` — Android request/response, upload and run lifecycle contracts
- `docs/DEXCALC_ANDROID_RENDERER_IMPLEMENTATION_ADDENDUM.md` — ready-to-send AI Studio renderer implementation instructions

New private attachment endpoints:
- `POST /api/v1/agent/attachments/upload-url` — authenticated conversation-scoped signed upload reservation
- `POST /api/v1/agent/attachments/complete` — verify actual uploaded object and mark it ready
- `POST /api/v1/agent/attachments/resolve` — mint short-lived private preview URLs for the owning user/thread

For a new conversation, the upload-url endpoint may create a thread and return `threadId`. Android uploads the actual bytes directly to the returned signed Storage URL, then calls complete and includes the resulting `attachmentId` in `POST /api/v1/agent/start`.

Agent start now accepts `clientMessageId` (a UUID generated once per intentional send) and up to eight ready `attachmentIds`. The backend uses an atomic database function and unique constraints to prevent duplicate run/message creation on retries.

Short conversational turns use the synchronous Responses API path; longer tool/attachment/follow-up work retains background mode. Background status polling only processes a provider response after it reaches a terminal status and obtains an atomic processing lease.

## Applying database migrations

Migrations are versioned under `supabase/migrations/`. The current DexCalc project must have the following versions applied:

- `20261116165149_initial_agent_schema`
- `20261116171048_move_agent_run_state_to_public`
- `20261117155525_create_profiles_for_onboarding`
- `20261118112200_create_private_agent_attachments`
- `20261118131706_agent_execution_idempotency`
- `20261118144038_atomic_agent_run_start`
- `20261119140016_create_private_agent_artifacts`
- `20261119140130_index_agent_artifacts_thread_id`
- `20261122191620_expand_agent_artifact_files` (required for multi-file website bundles and per-file downloads)

Apply the artifact migrations in order: `20261119140016_create_private_agent_artifacts`, then `20261119140130_index_agent_artifacts_thread_id`, then `20261122191620_expand_agent_artifact_files`. The final migration creates the private `agent_artifact_files` table and raises the private artifact bucket/storage limits for multi-file bundles.

Do not run a migration twice manually if Supabase already records its version. Check `supabase_migrations.schema_migrations` or the Supabase migration list first.


## Generated artifact support (Stage 3)

DexCalc AI can create private website previews and downloadable files:
- `POST /api/v1/agent/artifacts/resolve` — refresh an authenticated user's preview/download links by artifact ID.
- `GET /api/v1/agent/artifacts/preview` — serve an owner-bound, short-lived website preview with restrictive CSP headers.

New AI responses use the Agent Block Spec's canonical `website`, `download` and `bundle` block types. Legacy `website_preview` and `file_artifact` remain accepted for existing Android clients. The backend materializes source into private HTML previews, ZIP projects and single-file downloads. Raw generated source is removed from persisted chat responses after successful storage. Android stores `artifactId`, not expiring URLs, and refreshes links on demand.

Apply `20261119140016_create_private_agent_artifacts` before testing website/file artifacts. Apply `20261122191620_expand_agent_artifact_files` after it before testing multi-file bundles and individual source-file downloads. Check the Supabase migration history first; do not reapply recorded migrations.


## Stage 3 and Stage 4 handoff

- `docs/DEXCALC_AI_STUDIO_VISUALS_AND_PREVIEW_V2.md` — current Android implementation source of truth for expanded charts, diagrams, Claude-style website preview, canonical website/download/bundle blocks, and secure downloads. This supersedes the earlier Stage 3 handoff for new work.
- `docs/DEXCALC_STAGE_4_INTEGRATION_REGRESSION_PLAN.md` — end-to-end release verification gate.
- `npm run validate:agent-contract` — validates strict response schema structure and website/file artifact input + materialized payload examples.
- `npm run build` now runs TypeScript typecheck and the response-contract validation.


## Visual and website preview refinement

The current additive chart/diagram and website-preview implementation is documented in:
- `docs/DEXCALC_AI_STUDIO_VISUALS_AND_PREVIEW_V2.md` — current AI Studio implementation handoff and Claude-style preview requirements.
- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md` — typed blocks and chart/diagram fields. New output uses `website`, `download` and `bundle`; legacy `website_preview` / `file_artifact` remain compatible.
- `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json` — strict structured-output contract.

Run `npm run validate:agent-contract` to validate legacy and canonical artifact payloads plus expanded chart/diagram fixtures. Backend artifact IDs remain persistent; signed preview/download URLs are short-lived and resolved again on demand.
