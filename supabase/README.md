# Supabase database setup

The canonical initial schema is in `supabase/schema.sql`.

Apply it only after the dedicated DexCalc project is created and healthy. It creates the cloud agent tables only; it does not migrate existing Room data.

Security properties:
- RLS enabled on every table.
- Authenticated users can only SELECT rows where `user_id = auth.uid()`.
- Client roles have no direct INSERT, UPDATE or DELETE privileges.
- Vercel uses a server-only Supabase secret key for writes after it verifies the caller's JWT.
- `public.agent_run_state` stores Gemini interaction IDs and pending tool/approval data. It has RLS enabled, no client-role privileges or client policies, and is writable only with the server-side secret key.

After applying, run Supabase database advisors and verify cross-user reads are denied, own-user reads succeed, and client-side writes are denied. Enable Realtime only for `public.agent_run_events` after the Android event subscriber is ready.
