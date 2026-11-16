# DexCalc Vercel deployment and Supabase setup

## Current Supabase project

- Project: DexCalc
- Project ref: `acazxzptrsqavutyhwlc`
- Region: Ireland (`eu-west-1`)
- URL: `https://acazxzptrsqavutyhwlc.supabase.co`
- Publishable key: see `.env.example` (safe to embed in the Android app; it is not a user session)
- Initial migration: `initial_agent_schema` (already applied and verified)

Do not connect this backend to the Studio Ai or Up Skills Supabase projects.

## 1. Configure Supabase Auth for guest-first use

The Android report contains GuestMode, but this project must issue a real Supabase JWT before protected agent endpoints can be called.

In the Supabase Dashboard:
1. Open **Authentication → Sign In / Providers**.
2. Enable **Anonymous Sign-Ins**.
3. Save the configuration.
4. Keep manual identity linking disabled until the app's account-linking flow is ready. Enable it later only when that flow has been tested.
5. Consider enabling CAPTCHA/Turnstile and review Auth rate limits before public release.

Android should call Supabase Kotlin Auth `signInAnonymously()` for a guest session, persist/refresh the session using the SDK, and send the current session access token as `Authorization: Bearer <access_token>`. Never send only the publishable key as the Authorization bearer.

Anonymous sessions are tied to a generated user identity. Users may lose an anonymous identity if they sign out, clear app data, or change devices before linking an account. Explain this to users before relying on guest-only cloud history.

## 2. Import this GitHub repository into Vercel

1. Open https://vercel.com/new.
2. Import `chidieberegracedev-on/dexcalculator-backend-` from GitHub.
3. Framework preset: **Other** (Vercel should detect the root `api/` directory as Node.js Functions).
4. Root Directory: repository root.
5. Node.js runtime: **22.x**.
6. Function region: `dub1` (Dublin), already configured in `vercel.json`.
7. Leave the output directory empty. This is an API-only project, not a static frontend.
8. Connect the project and deploy.

GitHub Actions runs a strict TypeScript check on every push to `main`. Fix any failed check before promoting a commit to production.

## 3. Add Vercel Environment Variables

In **Vercel → DexCalc backend project → Settings → Environment Variables**, add:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `https://acazxzptrsqavutyhwlc.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | The `sb_publishable_...` value from `.env.example` |
| `SUPABASE_SECRET_KEY` | Create/copy the DexCalc `sb_secret_...` key from Supabase Settings → API Keys |
| `GEMINI_API_KEY` | The Gemini API key from the Google AI Studio / Gemini API project |
| `GEMINI_MODEL_ID` | A model ID verified as enabled for that Gemini API key |
| `DEXCALC_APP_ENV` | `production` |

Set these for **Production** and **Preview** environments. Only add them to Development if local backend development requires them.

Security:
- The Gemini API key and Supabase secret key belong only in Vercel's server-side environment variables.
- Never commit them to GitHub.
- Never put them in Android BuildConfig, Gradle resources, source code, logs, or the APK.
- The Supabase publishable key is designed for client use, but it is still not an authenticated user's access token.
- Never use a legacy service-role key where a new secret key is available.

## 4. Verify the deployment

After deployment, Vercel provides a URL such as `https://<deployment>.vercel.app`.

Test:
1. `GET https://<deployment-domain>/api/health` should return HTTP 200 with `checks.supabaseConfigured=true`, `checks.supabaseReachable=true`, and `checks.geminiConfigured=true`. This actively checks Supabase database connectivity; Gemini key validity is finally proven by a live agent request.
2. `GET /api/v1/agent/skills` without a user token should return HTTP 401.
3. Sign in anonymously on Android and call `GET /api/v1/agent/skills` with the Supabase access JWT. It should return HTTP 200 and the skill catalog.
4. Run a controlled test message that asks for no app mutations first. Confirm a completed response and check the row in `agent_runs`.
5. Test one harmless Android tool call, then a reversible write, then a destructive operation with approval. Do this in a test account before public release.

Do not enable the Android Agent feature flag in production until the live JWT and API contract tests pass.

## 5. Android configuration values

The Android app may receive:
- Supabase URL: `https://acazxzptrsqavutyhwlc.supabase.co`
- Supabase publishable key: the safe `sb_publishable_...` value in `.env.example`
- Backend base URL: the Vercel production deployment URL

It must obtain the current user access token from Supabase Auth at runtime.

The actual Vercel URL is not known until the user imports and deploys the repository. Do not hardcode a placeholder URL into the production build.

## 6. Not yet verified

- The backend has passed GitHub TypeScript CI, but it has not yet been deployed to the user's Vercel account.
- Gemini requests have not been live-tested because the Gemini API key is not configured.
- Android DTO compatibility has not been proven because the report upload did not include `AgentModels.kt` or the complete `DEXCALC_AGENT_TOOL_REGISTRY.md`.
- Physical Android notification sound, permission dialog, and launcher widget pinning remain handset tests.
