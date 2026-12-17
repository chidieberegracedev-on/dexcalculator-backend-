# Money Manager daily job

The endpoint is implemented at POST /api/v1/money/jobs/daily. It has no user JWT flow: it accepts only the x-dexcalc-money-job-secret shared-secret header. It uses the backend service client for the opt-in profile/ledger batch read and writes only money_insights and money_score_snapshots.

## Configure the secret

1. Generate a random secret with at least 32 characters.
2. Set MONEY_DAILY_JOB_SECRET in Vercel for the Production environment (and Preview only if you intend to test the endpoint there).
3. Store the same secret in Supabase Vault under the unique name dexcalc_money_daily_job_secret.
4. Store the deployed backend origin in Vault under dexcalc_backend_url (for example, the Vercel production origin without a trailing slash).

Example Vault SQL (replace both placeholders locally; do not commit the real values):

\`\`\`sql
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
\`\`\`

The Vault extension is already installed in the current DexCalc project. The job has deliberately not been scheduled or enabled by this implementation.

## Enable pg_cron and pg_net when ready

The current DexCalc project has Postgres 17.12, but pg_cron and pg_net are not installed. Enable them from Supabase Database → Extensions, or run the following SQL in the Supabase SQL editor when you are ready:

\`\`\`sql
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;
\`\`\`

pg_net is currently documented by Supabase as beta; confirm the current extension behavior before a production enablement.

## Schedule the hourly request (not yet run)

This invokes the endpoint hourly. The processor checks each user's timezone and processes that user's local day only when the local hour is exactly two hours before brief_local_hour. It scans profiles in pages of 100 and stops at a 45-second processing budget. If hasMore is returned, use the returned nextCursor to continue the same run through an orchestrator; the cron trigger itself does not store that cursor.

\`\`\`sql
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
      'timeBudgetMs', 45000
    ),
    timeout_milliseconds := 55000
  ) as request_id;
  $$
);
\`\`\`

Do not put the shared secret directly in cron.job, source control, or logs. Use Vault.

To inspect the scheduled job and its run history:

\`\`\`sql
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
\`\`\`

To disable the job:

\`\`\`sql
select cron.unschedule('dexcalc-money-daily-hourly');
\`\`\`

## Endpoint request/response

Manual invocation is a real processing run, not a dry run:

\`\`\`bash
curl -X POST "$DEXCALC_BACKEND_URL/api/v1/money/jobs/daily" \\
  -H "Content-Type: application/json" \\
  -H "x-dexcalc-money-job-secret: $MONEY_DAILY_JOB_SECRET" \\
  -d '{"batchSize":100,"timeBudgetMs":45000}'
\`\`\`

The JSON response reports processed, skipped, failed, number of scanned batches, elapsed time, and whether continuation is available. Supply cursor from nextCursor in the next request to continue after a time-budget boundary.

## Determinism and idempotency

- No OpenAI call is made by the job.
- Only profiles with ai_proactive_enabled = true, ai_data_access != 'off', and a non-null ai_access_decided_at are eligible.
- A user is processed only when their local clock is two hours before brief_local_hour and their latest Money Manager activity is within 21 days.
- Existing (user_id, as_of) snapshots are skipped.
- Insights are upserted with (user_id, dedupe_key) conflict-ignore semantics so dismissed/seen rows are not replaced.
- Insights are written before the snapshot. If snapshot persistence fails, a retry can safely re-run; insight dedupe prevents duplicate rows.
- money_score_snapshots.score is NOT NULL. Low confidence is stored as 0 only as a storage sentinel, alongside confidence = 'low'; API/tool readers must suppress the numeric value. The existing summary tool already returns null for low-confidence snapshots.
