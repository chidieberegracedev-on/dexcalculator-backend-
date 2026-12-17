# Money Manager daily job

The endpoint is implemented at POST /api/v1/money/jobs/daily. It has no user JWT flow: it accepts only the x-dexcalc-money-job-secret shared-secret header. It uses the backend service client for the opt-in profile/ledger batch read and writes only money_insights and money_score_snapshots.

## Configure the secret

1. Generate a random secret with at least 32 characters.
2. Set MONEY_DAILY_JOB_SECRET in Vercel for the Production environment (and Preview only if you intend to test the endpoint there).
3. Store the same secret in Supabase Vault under the unique name dexcalc_money_daily_job_secret.
4. Store the deployed backend origin in Vault under dexcalc_backend_url (for example, the Vercel production origin without a trailing slash).

Example Vault SQL (replace both placeholders locally; do not commit the real values):

~~~sql
select vault.create_secret(
  '<YOUR_BACKEND_ORIGIN>',
  'dexcalc_backend_url',
  'DexCalc backend origin used by the Money Manager cron job'
);

select vault.create_secret(
  '<SAME_RANDOM_SECRET_AS_VERCEL>',
  'dexcalc_money_daily_job_secret',
  'Shared secret for POST /api/v1/money/jobs/daily'
);
~~~

The Vault extension is already installed in the current DexCalc project. The job has deliberately not been scheduled or enabled by this implementation.

## Enable pg_cron and pg_net when ready

The current DexCalc project has Postgres 17.12, but pg_cron and pg_net are not installed. Enable them from Supabase Database → Extensions, or run the following SQL in the Supabase SQL editor when you are ready:

~~~sql
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create schema if not exists extensions;
create extension if not exists pg_net with schema extensions;
~~~

Supabase currently documents pg_net as beta and recommends installing it in the extensions schema rather than public. Its API signatures may change; re-check the current documentation before production enablement.

## Schedule the hourly request (not yet run)

This invokes the endpoint hourly. The processor checks each user's timezone and processes that user's local day only when the local hour is exactly two hours before brief_local_hour. Each invocation scans profile pages of 100 and uses a maximum 25-second processing budget inside the configured 60-second Vercel function duration.

When more profiles remain, the endpoint uses Vercel waitUntil to invoke the next page with the returned cursor, the same batch size and budget, and an incremented continuationDepth. The chain is bounded at 50 continuation invocations. Set DEXCALC_BACKEND_URL to the public production origin if you use a custom domain; otherwise the route uses Vercel's VERCEL_URL deployment origin. The response field continuationScheduled means the next HTTP request was queued as a background task, not that the entire chain has finished. If no origin is available, the chain fails, or continuationLimitReached is true, use nextCursor to resume manually. Vercel waitUntil work shares the function's maximum duration, which is why each batch has a shorter budget.

~~~sql
select cron.schedule(
  'dexcalc-money-daily-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url := (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'dexcalc_backend_url'
    ) || '/api/v1/money/jobs/daily',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dexcalc-money-job-secret', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'dexcalc_money_daily_job_secret'
      )
    ),
    body := jsonb_build_object(
      'batchSize', 100,
      'timeBudgetMs', 25000
    ),
    timeout_milliseconds := 55000
  ) as request_id;
  $$
);
~~~

Do not put the shared secret directly in cron.job, source control, or logs. Use Vault.

To inspect the scheduled job and its run history:

~~~sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'dexcalc-money-daily-hourly';

select *
from cron.job_run_details
where jobid = (
  select jobid from cron.job
  where jobname = 'dexcalc-money-daily-hourly'
)
order by start_time desc
limit 20;
~~~

To disable the job:

~~~sql
select cron.unschedule('dexcalc-money-daily-hourly');
~~~

## Resolve pending proposals

The Android app reads its own pending money_agent_actions rows through Supabase. The live project grants authenticated users SELECT but not table-level UPDATE, so after the app applies or rejects a proposal through its normal Room/repository flow, it reports the outcome to:

POST /api/v1/money/actions/resolve

This endpoint requires the user's normal Bearer session, verifies ownership with the request-scoped JWT/RLS client, then uses the backend service client to update only that user's still-pending action row. It accepts resolution values applied, rejected, or failed. An applied resolution must include the app's successful repository result (maximum 4 KB). Expired proposals are marked expired and cannot be applied. No ledger data is written by this endpoint; the app remains responsible for the actual local change and subsequent sync.

Example request body:

~~~json
{
  "actionId": "ACTION_UUID_FROM_SYNC",
  "resolution": "applied",
  "result": {
    "success": true,
    "repository": "money-goals",
    "entityId": "GOAL_UUID"
  }
}
~~~

For a rejected action, send resolution: rejected. For a local repository failure, send resolution: failed and a short result object describing the failure. The endpoint does not accept arbitrary updates to the action payload, user_id or proposal status.

## Endpoint request/response

Manual invocation is a real processing run, not a dry run:

~~~bash
curl -X POST "$DEXCALC_BACKEND_URL/api/v1/money/jobs/daily" \\
  -H "Content-Type: application/json" \\
  -H "x-dexcalc-money-job-secret: $MONEY_DAILY_JOB_SECRET" \\
  -d '{"batchSize":100,"timeBudgetMs":45000}'
~~~

The JSON response reports processed, skipped, failed, number of scanned profile pages, elapsed time, hasMore, nextCursor, continuationScheduled, and (if applicable) continuationLimitReached. For a one-off manual run, poll the job logs; for a partial run, supply cursor from nextCursor and increment continuationDepth until all profiles are scanned or the bounded depth is reached.

## Determinism and idempotency

- No OpenAI call is made by the job.
- Only profiles with ai_proactive_enabled = true, ai_data_access != 'off', and a non-null ai_access_decided_at are eligible.
- A user is processed only when their local clock is two hours before brief_local_hour and their latest Money Manager activity is within 21 days.
- Existing (user_id, as_of) snapshots are skipped.
- Insights are upserted with (user_id, dedupe_key) conflict-ignore semantics so dismissed/seen rows are not replaced.
- Insights are written before the snapshot. If snapshot persistence fails, a retry can safely re-run; insight dedupe prevents duplicate rows.
- money_score_snapshots.score is NOT NULL. Low confidence is stored as 0 only as a storage sentinel, alongside confidence = 'low'; API/tool readers must suppress the numeric value. The existing summary tool already returns null for low-confidence snapshots.
