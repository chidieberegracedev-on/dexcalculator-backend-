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
  ├─ Orchestrate Gemini Interactions API
  ├─ Persist threads, runs, messages and events
  └─ Return typed responses / local-tool requests
       ↓
Supabase (Ireland: eu-west-1)
  ├─ Auth
  ├─ PostgreSQL + RLS
  └─ Realtime run events (enable when the mobile event stream is ready)

Gemini API (server-side key only)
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

The live DexCalc Supabase project could not yet be created because the connected Supabase organization has reached its two-active-free-project limit. Do not point this backend at the Studio AI or Up Skills project. Once a dedicated DexCalc project is available, add its credentials to Vercel and apply the versioned database schema before enabling agent endpoints.

## Environment variables

Configure these in **Vercel → Project → Settings → Environment Variables**:

| Name | Purpose |
|---|---|
| `SUPABASE_URL` | Dedicated DexCalc Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key used to verify user sessions |\n| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key for backend writes; never expose to Android |
| `GEMINI_API_KEY` | Secret Gemini API key, server-side only |
| `GEMINI_MODEL_ID` | Confirmed Gemini API model ID |
| `DEXCALC_APP_ENV` | Optional environment label |

Never commit real environment values. Never put the Gemini API key, Supabase secret key, or service-role key in the Android app, GitHub, or a `NEXT_PUBLIC_*` variable. The client must send a real Supabase user access token in the Authorization header; a publishable key alone does not authenticate a user.

## Deploy on Vercel

1. In Vercel, choose **Add New → Project** and import this private GitHub repository: `chidieberegracedev-on/dexcalculator-backend-`.
2. Use the Other framework preset (Vercel detects the `api/` functions).
3. Keep the repository root as the Root Directory.
4. Add the environment variables above after the dedicated DexCalc Supabase project is ready.
5. Deploy. Vercel will create preview deployments for branches and production deployments from the configured production branch.
6. Test `GET /api/health`; it returns HTTP 503 until all required environment variables are configured, and HTTP 200 after configuration is present.

## Planned API surface

- `GET /api/health` — deployment and environment readiness
- `POST /api/v1/agent/start` — authenticate, create a run, begin a Gemini interaction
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
